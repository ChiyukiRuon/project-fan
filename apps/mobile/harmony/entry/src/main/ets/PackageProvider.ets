import { FanPackage } from './FanDevice'
import { RNPackageContext, RNOHPackage } from '@rnoh/react-native-openharmony'
import { ReanimatedWorkletPackage } from '@react-native-ohos/react-native-worklets'
import { ReanimatedPackage } from '@react-native-ohos/react-native-reanimated'
import { SvgPackage } from '@react-native-ohos/react-native-svg'
import { SafeAreaViewPackage } from '@react-native-ohos/react-native-safe-area-context'
import GestureHandlerPackage from '@react-native-ohos/react-native-gesture-handler'

export function createPackages(ctx: RNPackageContext): RNOHPackage[] {
    return [
        new ReanimatedWorkletPackage(ctx),
        new ReanimatedPackage(ctx),
        new GestureHandlerPackage(ctx),
        new SafeAreaViewPackage(ctx),
        new SvgPackage(ctx),
        new FanPackage(ctx),
    ]
}
