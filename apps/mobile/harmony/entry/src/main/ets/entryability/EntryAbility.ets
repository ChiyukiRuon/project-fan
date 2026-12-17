import { AbilityConstant, Want } from '@kit.AbilityKit'
import { RNAbility, RNOHLogger, StandardRNOHLogger } from '@rnoh/react-native-openharmony'
import { capturePush } from '../FanPush'

export default class EntryAbility extends RNAbility {
    override onCreate(want: Want, launchParam?: AbilityConstant.LaunchParam): void {
        capturePush(want)
        super.onCreate(want, launchParam)
    }

    override onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
        capturePush(want)
        super.onNewWant(want, launchParam)
    }

    // 默认信息日志会记录完整的授权回调和邀请链接。
    protected override createLogger(): RNOHLogger {
        return new StandardRNOHLogger('warn')
    }

    override getPagePath(): string {
        return 'pages/Index'
    }
}
