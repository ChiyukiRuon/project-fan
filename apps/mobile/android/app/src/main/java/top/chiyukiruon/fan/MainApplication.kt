package top.chiyukiruon.fan

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      useDevSupport = BuildConfig.DEBUG,
      packageList = PackageList(this).packages.apply {
        add(FanAuthBrowserPackage())
        add(FanDevicePackage())
        add(FanPushPackage())
      },
    ).also { host ->
      if (BuildConfig.DEBUG) {
        host.devSupportManager?.devSettings?.packagerConnectionSettings?.debugServerHost =
          "192.168.31.177:8081"
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    FanNotifications.createChannels(this)
    loadReactNative(this)
  }
}
