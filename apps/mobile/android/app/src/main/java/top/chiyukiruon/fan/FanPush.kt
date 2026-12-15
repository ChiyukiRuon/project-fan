package top.chiyukiruon.fan

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import java.lang.ref.WeakReference
import java.util.UUID

private const val NAME = "FanPush"
internal fun Context.pushPreferences() = getSharedPreferences("fan_push", Context.MODE_PRIVATE)

class FanPushPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext) =
      if (name == NAME) FanPush(reactContext) else null
  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(NAME to ReactModuleInfo(NAME, FanPush::class.java.name, false, false, false, false))
  }
}

class FanPush(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = NAME
  override fun getConstants(): MutableMap<String, Any> =
      mutableMapOf("configured" to FirebaseApp.getApps(context).isNotEmpty())
  private val prefs = context.pushPreferences()
  private val main = Handler(Looper.getMainLooper())
  private val pending = mutableListOf<Promise>()
  private val timeout = Runnable { fail() }

  companion object {
    private var current = WeakReference<FanPush>(null)

    fun signal(name: String) {
      Handler(Looper.getMainLooper()).post {
        val module = current.get() ?: return@post
        if (name == "fanPushChanged" && module.pending.isNotEmpty()) module.resolve()
        else if (module.context.hasActiveReactInstance()) module.context.emitDeviceEvent(name)
      }
    }
  }

  override fun initialize() {
    super.initialize()
    current = WeakReference(this)
  }

  private fun fail() {
    main.removeCallbacks(timeout)
    pending.forEach { it.reject("registration_failed", "无法连接推送服务") }
    pending.clear()
  }

  private fun resolve() {
    val id = prefs.getString("fid", null) ?: return
    val installation = prefs.getString("installation", null) ?: UUID.randomUUID().toString().also {
      prefs.edit().putString("installation", it).apply()
    }
    main.removeCallbacks(timeout)
    pending.forEach { promise ->
      promise.resolve(Arguments.createMap().apply {
        putString("provider", "fcm")
        putString("endpoint", id)
        putString("installationId", installation)
      })
    }
    pending.clear()
  }

  @ReactMethod
  fun registration(request: Boolean, api: String, promise: Promise) {
    main.post {
      if (FirebaseApp.getApps(context).isEmpty()) {
        promise.reject("firebase_missing", "未配置 Firebase")
        return@post
      }
      if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
        promise.reject("permission_denied", "请允许饭计划发送通知")
        return@post
      }
      pending.add(promise)
      if (pending.size > 1) return@post
      main.postDelayed(timeout, 15000)
      // Enabling auto-init can synchronously await a cached FID. Keep it off the main thread.
      context.runOnNativeModulesQueueThread {
        try {
          val messaging = FirebaseMessaging.getInstance()
          if (!messaging.isAutoInitEnabled) messaging.isAutoInitEnabled = true
          main.post { if (promise in pending) resolve() }
          messaging.register().addOnFailureListener { if (promise in pending) fail() }
        } catch (_: Exception) {
          main.post { if (promise in pending) fail() }
        }
      }
    }
  }

  @ReactMethod
  fun takePlan(promise: Promise) {
    main.post {
      val intent = context.currentActivity?.intent
      val id = intent?.getStringExtra("planId")
      intent?.removeExtra("planId")
      promise.resolve(id)
    }
  }

  @ReactMethod
  fun allow(plan: String, promise: Promise) {
    val plans = prefs.getStringSet("plans", emptySet()).orEmpty()
    prefs.edit().putStringSet("plans", plans + plan).apply()
    promise.resolve(null)
  }

  @ReactMethod
  fun stop(planId: String, promise: Promise) {
    val manager = NotificationManagerCompat.from(context)
    if (planId.isEmpty()) {
      if (FirebaseApp.getApps(context).isNotEmpty()) FirebaseMessaging.getInstance().isAutoInitEnabled = false
      prefs.edit().remove("plans").apply()
      manager.cancelAll()
    } else {
      val plans = prefs.getStringSet("plans", emptySet()).orEmpty()
      prefs.edit().putStringSet("plans", plans - planId).apply()
      manager.cancel(planId, 2)
    }
    promise.resolve(null)
  }
}
