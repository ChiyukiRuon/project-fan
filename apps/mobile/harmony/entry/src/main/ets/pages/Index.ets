import { RNApp, RNOHCoreContext, ResourceJSBundleProvider } from '@rnoh/react-native-openharmony'
import { createPackages } from '../PackageProvider'

@Entry
@Component
struct Index {
    @StorageLink('RNOHCoreContext') private ctx: RNOHCoreContext | undefined = undefined

    build() {
        Column() {
            if (this.ctx) {
                RNApp({
                    appKey: 'Fan',
                    rnInstanceConfig: {
                        name: 'Fan',
                        createRNPackages: createPackages,
                        fontResourceByFontFamily: {},
                        enableDebugger: false,
                    },
                    jsBundleProvider: new ResourceJSBundleProvider(
                        this.ctx.uiAbilityContext.resourceManager, 'bundle.harmony.js'
                    ),
                })
            }
        }
        .width('100%')
        .height('100%')
    }
}
