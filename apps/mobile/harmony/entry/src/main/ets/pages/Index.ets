import { webview } from '@kit.ArkWeb'
import { calendarManager } from '@kit.CalendarKit'

const appOrigin = 'http://192.168.31.177:5173'

class CalendarBridge {
    private controller: webview.WebviewController
    private ui: UIContext
    private editing: boolean = false

    constructor(controller: webview.WebviewController, ui: UIContext) {
        this.controller = controller
        this.ui = ui
    }

    private isAppPage(): boolean {
        try {
            const caller = this.controller.getLastJavascriptProxyCallingFrameUrl()
            return caller.startsWith(appOrigin + '/') && this.controller.getUrl().startsWith(appOrigin + '/')
        } catch {
            return false
        }
    }

    open(title: string, location: string, startTime: number, endTime: number, notes: string): void {
        if (this.editing || !this.isAppPage()) return
        if (typeof title !== 'string' || typeof location !== 'string' || typeof notes !== 'string' ||
            !Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime) || endTime <= startTime) return
        this.edit({
            type: calendarManager.EventType.NORMAL,
            title,
            location: { location },
            startTime,
            endTime,
            description: notes,
        })
    }

    private async edit(event: calendarManager.Event): Promise<void> {
        this.editing = true
        try {
            const context = this.ui.getHostContext()
            if (!context) throw new Error('calendar_unavailable')
            await calendarManager.getCalendarManager(context).editEvent(event)
        } catch {
            try {
                this.ui.getPromptAction().showToast({ message: '无法打开日历，请稍后重试' })
            } catch {
                console.error('无法打开日历')
            }
        } finally {
            this.editing = false
        }
    }
}

@Entry
@Component
struct Index {
    private controller: webview.WebviewController = new webview.WebviewController()
    private calendar: CalendarBridge = new CalendarBridge(this.controller, this.getUIContext())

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
            Web({ src: appOrigin, controller: this.controller })
                .javaScriptAccess(true)
                .javaScriptProxy({
                    object: this.calendar,
                    name: 'FanCalendar',
                    methodList: ['open'],
                    controller: this.controller,
                })
                .domStorageAccess(true)
                .fileAccess(false)
                .width('100%')
                .height('100%')
        }
    }
}
