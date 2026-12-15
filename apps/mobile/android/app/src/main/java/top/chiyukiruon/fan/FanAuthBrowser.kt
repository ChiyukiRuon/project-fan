package top.chiyukiruon.fan

import android.content.Intent
import android.net.Uri
import androidx.browser.auth.AuthTabIntent
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsService
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

private const val NAME = "FanAuthBrowser"

class FanAuthBrowserPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext) =
      if (name == NAME) FanAuthBrowser(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(NAME to ReactModuleInfo(NAME, FanAuthBrowser::class.java.name, false, false, false, false))
  }
}

class FanAuthBrowser(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = NAME

  @ReactMethod
  fun open(address: String, scheme: String, promise: Promise) {
    reactApplicationContext.runOnUiQueueThread {
      try {
        val activity = reactApplicationContext.currentActivity as? MainActivity
        if (activity == null || activity.isFinishing) {
          promise.reject("auth_unavailable", "无法打开登录窗口")
          return@runOnUiQueueThread
        }
        val services = Intent(CustomTabsService.ACTION_CUSTOM_TABS_CONNECTION)
        val packages = activity.packageManager.queryIntentServices(services, 0).map { it.serviceInfo.packageName }
        val browser = CustomTabsClient.getPackageName(activity, packages)
        if (browser == null) {
          promise.reject("auth_unavailable", "请安装支持应用内授权的浏览器")
          return@runOnUiQueueThread
        }
        val tab = AuthTabIntent.Builder().build()
        tab.intent.setPackage(browser)
        activity.openAuthTab(tab, Uri.parse(address), scheme, promise)
      } catch (error: Exception) {
        promise.reject("auth_unavailable", "无法打开登录窗口", error)
      }
    }
  }
}
