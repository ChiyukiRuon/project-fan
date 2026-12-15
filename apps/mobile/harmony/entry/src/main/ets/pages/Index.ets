import { webview } from '@kit.ArkWeb'

@Entry
@Component
struct Index {
    private controller: webview.WebviewController = new webview.WebviewController()

    onBackPress(): boolean {
        try {
            if (!this.controller.accessBackward()) return false
            this.controller.backward()
            return true
        } catch {
            return false
        }
    }

    build() {
        Column() {
            Web({ src: 'http://192.168.31.177:5173', controller: this.controller })
                .javaScriptAccess(true)
                .domStorageAccess(true)
                .fileAccess(false)
                .width('100%')
                .height('100%')
        }
    }
}
