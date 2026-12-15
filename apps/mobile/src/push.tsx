import { useEffect, useRef, useState } from 'react'
import {
    AppState,
    DeviceEventEmitter,
    Linking,
    NativeEventEmitter,
    NativeModules,
    PermissionsAndroid,
    Platform,
    Text,
    View,
} from 'react-native'
import { Spinner, Switch } from 'heroui-native'
import * as Keychain from 'react-native-keychain'
import type { PushRegistration } from '@fan/contracts'
import type { WorkspaceState } from '@fan/hooks'
import { Action, Panel, styles, useDelayedFlag } from './ui'

const apple = Platform.OS === 'ios'
const native: {
    configured?: boolean
    registration(request: boolean, api: string): Promise<PushRegistration>
    takePlan(): Promise<string | null>
    stop(id: string): Promise<void>
    allow(plan: string): Promise<void>
} = NativeModules.FanPush
const events = apple ? new NativeEventEmitter(NativeModules.FanPush) : DeviceEventEmitter
const preferences = (base: string) => ({
    service: 'top.chiyukiruon.fan.push.' + base,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
})
type Binding = { device: string; plans: string[] }

export async function clearPush(base: string) {
    const storage = preferences(base)
    await Promise.allSettled([native.stop(''), Keychain.resetGenericPassword(storage)])
}

function message(error: unknown) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined
    if (code === 'permission_denied') return '系统通知已关闭，请在系统设置中允许通知。'
    if (code === 'firebase_missing') return '此版本未配置 Firebase，暂时无法接收通知。'
    if (code === 'registration_failed') return '暂时无法向推送服务注册，请稍后重试。'
    if (error instanceof Error && error.message === 'storage')
        return '无法保存本机通知设置，请检查设备的安全存储。'
    if (error instanceof Error && error.message === 'push_unavailable')
        return '服务器尚未启用推送。'
    if (error instanceof Error && error.message === 'activity_disabled')
        return '暂时无法开启，请检查系统实时活动权限后重试。'
    return '无法同步通知设置，请检查网络后重试。'
}

export function usePush(w: WorkspaceState, base: string, expired: () => void) {
    const { api, profile, showPlan, busy } = w
    const user = profile?.id
    const storage = preferences(base)
    const [loaded, setLoaded] = useState(false)
    const [binding, setBinding] = useState<Binding>()
    const current = useRef<Binding | undefined>(undefined)
    const [pending, setPending] = useState('')
    const [issue, setIssue] = useState<{ key: string; text: string }>()
    const [open, setOpen] = useState('')
    const lock = useRef(false)
    const refresh = useRef(false)
    const alive = useRef(true)
    const [revision, setRevision] = useState(0)

    async function save(next?: Binding) {
        if (!alive.current || !user) return
        if (next) {
            if (!(await Keychain.setGenericPassword(user, JSON.stringify(next), storage)))
                throw new Error('storage')
        } else await Keychain.resetGenericPassword(storage)
        current.current = next
        setBinding(next)
    }

    async function change(plan: string, enabled: boolean, background = false) {
        if (!loaded || !user || lock.current) {
            if (background) refresh.current = true
            return
        }
        const key = plan || 'device'
        const previous = current.current
        if (background && !previous) return
        lock.current = true
        if (!background) setPending(key)
        setIssue((old) => (old?.key === key ? undefined : old))
        try {
            if (!enabled) {
                if (!previous) return
                if (plan) {
                    await api.untrackPlan(previous.device, plan)
                    await native.stop(plan)
                    await save({ ...previous, plans: previous.plans.filter((id) => id !== plan) })
                } else {
                    await api.unregisterDevice(previous.device)
                    await native.stop('')
                    await save()
                }
                return
            }
            if (!apple && native.configured === false)
                throw Object.assign(new Error(), { code: 'firebase_missing' })
            if (!background && !apple && Number(Platform.Version) >= 33) {
                const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
                if (!(await PermissionsAndroid.check(permission)))
                    await PermissionsAndroid.request(permission)
            }
            const endpoint = await native.registration(!background, base)
            if (!alive.current) return
            if (plan && apple && (!('startToken' in endpoint) || !endpoint.startToken))
                throw new Error('activity_disabled')
            const { id, plans } = await api.registerDevice(endpoint)
            const next = { device: id, plans }
            if (previous?.device !== id || previous.plans.join() !== plans.join()) await save(next)
            if (plan) {
                if (!apple) await native.allow(plan)
                try {
                    await api.trackPlan(id, plan, { mode: apple ? 'scheduled' : 'active' })
                } catch (error) {
                    if (!apple) await native.stop(plan)
                    throw error
                }
                await save({ device: id, plans: [...new Set([...next.plans, plan])] })
            }
        } catch (error) {
            if (error instanceof Error && error.message === 'unauthorized') expired()
            else {
                if (
                    background &&
                    previous &&
                    error instanceof Error &&
                    'code' in error &&
                    error.code === 'permission_denied'
                ) {
                    try {
                        await api.unregisterDevice(previous.device)
                        await native.stop('')
                        await save()
                    } catch {
                        /* Retry on the next foreground transition. */
                    }
                }
                setIssue({ key, text: message(error) })
            }
        } finally {
            lock.current = false
            setPending('')
            if (refresh.current) {
                refresh.current = false
                setRevision((v) => v + 1)
            }
        }
    }

    useEffect(() => {
        alive.current = true
        if (!user) return
        let cancelled = false
        async function restore() {
            const saved = await Keychain.getGenericPassword(storage)
            if (cancelled) return
            if (saved && saved.username === user) {
                const state = JSON.parse(saved.password) as Binding
                current.current = state
                setBinding(state)
            } else if (saved) await clearPush(base)
        }
        restore()
            .catch(() => setIssue({ key: 'device', text: '无法读取本机通知设置。' }))
            .finally(() => {
                if (!cancelled) setLoaded(true)
            })
        const take = () =>
            void native
                .takePlan()
                .then((id) => {
                    if (!cancelled && id && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id))
                        setOpen(id)
                })
                .catch(() => undefined)
        const sync = () => setRevision((n) => n + 1)
        const taps = events.addListener('fanPushOpen', take)
        const tokens = events.addListener('fanPushChanged', sync)
        const app = AppState.addEventListener('change', (state) => {
            if (state === 'active') {
                take()
                sync()
            }
        })
        take()
        return () => {
            alive.current = false
            cancelled = true
            taps.remove()
            tokens.remove()
            app.remove()
        }
    }, [user])
    useEffect(() => {
        if (loaded) void change('', true, true)
    }, [loaded, revision])
    useEffect(() => {
        if (!busy && open && user) {
            setOpen('')
            void showPlan(open)
        }
    }, [open, busy, showPlan, user])
    return { loaded, binding, pending, issue, change }
}
export type PushState = ReturnType<typeof usePush>

export function PushControl({ push, planId = '' }: { push: PushState; planId?: string }) {
    const key = planId || 'device'
    const tracking = Boolean(planId)
    const enabled = tracking ? !!push.binding?.plans.includes(planId) : Boolean(push.binding)
    const waiting = useDelayedFlag(!push.loaded || push.pending === key)
    const error = push.issue?.key === key ? push.issue.text : ''
    const missingFirebase = !apple && native.configured === false
    const label = tracking ? '集合动态' : '饭局通知'
    const hint = tracking
        ? apple
            ? '集合或用餐前 15 分钟开启锁屏实时活动。'
            : '在通知栏持续显示倒计时和成员预计行程。'
        : '在本机接收邀请、安排变更和出发提醒。'
    return (
        <Panel>
            <View style={styles.row}>
                <Text style={[styles.heading, styles.grow]}>{label}</Text>
                <View
                    style={{
                        height: 36,
                        width: 64,
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    {waiting ? (
                        <Spinner size="sm" />
                    ) : push.loaded ? (
                        <Switch
                            accessibilityLabel={label}
                            isSelected={enabled}
                            isDisabled={missingFirebase && !enabled}
                            onSelectedChange={(value) => void push.change(planId, value)}
                        />
                    ) : null}
                </View>
            </View>
            <Text style={styles.muted}>
                {missingFirebase ? '此版本未配置 Firebase，暂时无法接收通知。' : hint}
                {!missingFirebase && tracking && !push.binding
                    ? '开启时会同时开启本机饭局通知。'
                    : ''}
            </Text>
            {!!error && <Text style={styles.error}>{error}</Text>}
            {error.includes('系统') && (
                <Action
                    small
                    variant="ghost"
                    label="打开系统设置"
                    onPress={() => Linking.openSettings()}
                />
            )}
        </Panel>
    )
}
