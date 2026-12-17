import { Want } from '@kit.AbilityKit'
import { util } from '@kit.ArkTS'
import { BusinessError } from '@kit.BasicServicesKit'
import { notificationManager } from '@kit.NotificationKit'
import { preferences } from '@kit.ArkData'
import { pushService } from '@kit.PushKit'
import { UITurboModule, UITurboModuleContext } from '@rnoh/react-native-openharmony'

interface Registration {
    provider: string
    installationId: string
    endpoint: string
}

interface RegistrationError {
    error: string
}

// 冷启动时 JS 还没有订阅事件，保留最近一次点击直到工作区就绪。
let pendingPlan: string | null = null
let notifyOpen: (() => void) | undefined

export function capturePush(want: Want): void {
    const plan = want.parameters?.['planId']
    if (typeof plan !== 'string' || !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(plan)) return
    pendingPlan = plan
    notifyOpen?.()
}

export class FanPush extends UITurboModule {
    private token: string = ''
    private signal = (): void => this.ctx.rnInstance.emitDeviceEvent('fanPushOpen', null)

    constructor(ctx: UITurboModuleContext) {
        super(ctx)
        notifyOpen = this.signal
    }

    override __onDestroy__(): void {
        if (notifyOpen === this.signal) notifyOpen = undefined
    }

    async takePlan(): Promise<string | null> {
        const id = pendingPlan
        pendingPlan = null
        return id
    }

    async registration(request: boolean, _api: string): Promise<Registration | RegistrationError> {
        if (!canIUse('SystemCapability.Push.PushService')) return { error: 'push_unsupported' }
        const context = this.ctx.uiAbilityContext
        try {
            if (!await notificationManager.isNotificationEnabled()) {
                if (!request) return { error: 'permission_denied' }
                try {
                    await notificationManager.requestEnableNotification(context)
                } catch {
                    // 拒绝授权和不再弹窗都以系统最终状态为准。
                }
                if (!await notificationManager.isNotificationEnabled()) return { error: 'permission_denied' }
            }
            // 每次启动重新获取令牌，回到前台仅复查权限，避免频繁请求 Push Kit。
            if (!this.token) this.token = await pushService.getToken()
            if (!this.token) return { error: 'registration_failed' }
            const store = preferences.getPreferencesSync(context, { name: 'fan_push' })
            let installationId = store.getSync('installation', '') as string
            if (!installationId) {
                installationId = util.generateRandomUUID()
                store.putSync('installation', installationId)
                await store.flush()
            }
            return { provider: 'huawei', installationId, endpoint: this.token }
        } catch (error) {
            const code = (error as BusinessError).code
            if (code === 1000900014) return { error: 'push_unsupported' }
            if (code === 1000900010 || code === 1000900012) return { error: 'push_not_configured' }
            return { error: 'registration_failed' }
        }
    }

    async stop(_planId: string): Promise<void> {
        pendingPlan = null
        this.token = ''
        try {
            await notificationManager.cancelAll()
        } catch {
            // 系统清理失败不影响解除本机绑定。
        }
    }
}
