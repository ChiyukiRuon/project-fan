package top.chiyukiruon.fan

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.location.LocationManager
import android.content.pm.PackageManager
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

private const val NAME = "FanDevice"

class FanDevicePackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext) =
      if (name == NAME) FanDevice(reactContext) else null

  override fun createViewManagers(reactContext: ReactApplicationContext) = listOf(FanMapManager())

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(NAME to ReactModuleInfo(NAME, FanDevice::class.java.name, false, false, false, false))
  }
}

class FanDevice(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = NAME
  private val updates = AppUpdates(context)

  @ReactMethod
  fun installUpdate(asset: ReadableMap, promise: Promise) = updates.install(asset, promise)

  @ReactMethod
  fun cancelUpdate() = updates.cancel()

  override fun invalidate() {
    updates.cancel()
    super.invalidate()
  }

  override fun getConstants(): MutableMap<String, Any> {
    val context = reactApplicationContext
    val info = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    return mutableMapOf(
      "hasMap" to !info.metaData?.getString("com.amap.api.v2.apikey").isNullOrBlank(),
      "localApiHost" to BuildConfig.FAN_LOCAL_API_HOST
    )
  }

  @ReactMethod
  fun pickAvatar(promise: Promise) = pickImage(false, promise)

  @ReactMethod
  fun pickPlanPhotos(promise: Promise) = pickImage(true, promise)

  @ReactMethod
  fun preparePlanPhoto(id: String, promise: Promise) =
      AvatarImages.preparePlanPhoto(reactApplicationContext.contentResolver, reactApplicationContext.cacheDir, id, promise)

  @ReactMethod
  fun releasePlanPhoto(id: String, promise: Promise) {
    AvatarImages.releasePlanPhoto(id)
    promise.resolve(null)
  }

  @ReactMethod
  fun savePlanPhoto(url: String, promise: Promise) =
      AvatarImages.savePlanPhoto(reactApplicationContext.contentResolver, url, promise)

  private fun pickImage(original: Boolean, promise: Promise) {
    reactApplicationContext.runOnUiQueueThread {
      try {
        (reactApplicationContext.currentActivity as MainActivity).pickImage(original, promise)
      } catch (error: Exception) {
        promise.reject("picker_unavailable", error)
      }
    }
  }

  @ReactMethod
  fun cropAvatar(uri: String, x: Int, y: Int, size: Int, side: Int, promise: Promise) =
      AvatarImages.crop(uri, x, y, size, side, promise)

  @ReactMethod
  fun copyText(value: String, sensitive: Boolean, promise: Promise) {
    try {
      val clip = ClipData.newPlainText("饭计划", value)
      if (sensitive) {
        clip.description.extras = PersistableBundle().apply {
          putBoolean("android.content.extra.IS_SENSITIVE", true)
        }
      }
      reactApplicationContext.getSystemService(ClipboardManager::class.java)!!.setPrimaryClip(clip)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("copy_failed", error)
    }
  }

  @ReactMethod
  fun openCalendarEvent(event: ReadableMap, promise: Promise) {
    reactApplicationContext.runOnUiQueueThread {
      val activity = reactApplicationContext.currentActivity
      if (activity == null || activity.isFinishing || activity.isDestroyed) {
        promise.reject("calendar_unavailable", "无法打开日历")
        return@runOnUiQueueThread
      }
      try {
        val intent = Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI).apply {
          putExtra(CalendarContract.Events.TITLE, event.getString("title"))
          putExtra(CalendarContract.Events.EVENT_LOCATION, event.getString("location"))
          putExtra(CalendarContract.Events.DESCRIPTION, event.getString("notes"))
          putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, event.getDouble("startTime").toLong())
          putExtra(CalendarContract.EXTRA_EVENT_END_TIME, event.getDouble("endTime").toLong())
        }
        activity.startActivity(intent)
        promise.resolve(null)
      } catch (error: Exception) {
        promise.reject("calendar_unavailable", "无法打开日历", error)
      }
    }
  }

  @SuppressLint("MissingPermission")
  @ReactMethod
  fun position(promise: Promise) {
    val context = reactApplicationContext
    val handler = Handler(Looper.getMainLooper())
    handler.post {
      val signal = CancellationSignal()
      val timeout = Runnable {
        signal.cancel()
        promise.resolve(null)
      }
      try {
        val manager = context.getSystemService(LocationManager::class.java)!!
        val providers = manager.getProviders(true)
        val provider = listOf("fused", LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER)
            .firstOrNull { it in providers }
        if (provider == null) {
          promise.resolve(null)
          return@post
        }
        handler.postDelayed(timeout, 10000)
        LocationManagerCompat.getCurrentLocation(manager, provider, signal,
            ContextCompat.getMainExecutor(context)) { point ->
          handler.removeCallbacks(timeout)
          if (!signal.isCanceled) {
            promise.resolve(point?.let {
              Arguments.createMap().apply {
                putDouble("longitude", it.longitude)
                putDouble("latitude", it.latitude)
              }
            })
          }
        }
      } catch (error: Exception) {
        handler.removeCallbacks(timeout)
        promise.reject("location_failed", error)
      }
    }
  }
}
