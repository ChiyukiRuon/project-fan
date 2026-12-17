package top.chiyukiruon.fan

import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import com.facebook.react.common.LifecycleState
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import java.io.File
import java.util.concurrent.atomic.AtomicReference
import kotlin.concurrent.thread

internal class AppUpdates(private val context: ReactApplicationContext) {
  private val active = AtomicReference<ApkDownload>()

  fun cancel() {
    active.get()?.cancel()
  }

  @Suppress("DEPRECATION")
  private fun verify(file: File, version: String, build: Int) {
    val manager = context.packageManager
    val modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
    val flags = if (modern) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
    val installed = manager.getPackageInfo(context.packageName, flags)
    val candidate = manager.getPackageArchiveInfo(file.absolutePath, flags) ?: error("invalid_apk")
    fun signers(info: PackageInfo) = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P)
      info.signingInfo?.apkContentsSigners?.toSet() else info.signatures?.toSet()

    // 镜像中的摘要不能替代本机信任的签名。只允许同一应用、同一签名的更高构建。
    val trusted = signers(installed)
    check(candidate.packageName == context.packageName && candidate.versionName == version &&
        PackageInfoCompat.getLongVersionCode(candidate) == build.toLong() &&
        build > PackageInfoCompat.getLongVersionCode(installed) &&
        !trusted.isNullOrEmpty() && trusted == signers(candidate)) { "invalid_apk" }
  }

  fun install(asset: ReadableMap, promise: Promise) {
    val version = asset.getString("version").orEmpty()
    val build = asset.getInt("build")
    val size = asset.getDouble("size").toLong()
    val digest = asset.getString("sha256").orEmpty()
    val urls = asset.getArray("urls")?.toArrayList()?.filterIsInstance<String>().orEmpty()
    if (size !in 4L..(512L * 1024 * 1024) || !digest.matches(Regex("[0-9a-f]{64}")) ||
        urls.size != 2 || urls.any { !it.startsWith("https://") }) {
      promise.reject("invalid_apk", "安装包信息不完整")
      return
    }
    val job = ApkDownload(size, digest)
    if (!active.compareAndSet(null, job)) {
      promise.reject("update_busy", "正在下载安装包")
      return
    }
    thread(name = "FanUpdate") {
      val directory = File(context.cacheDir, "updates")
      val file = File(directory, "$digest.apk")
      val partial = File(directory, "download.part")
      try {
        directory.mkdirs()
        directory.listFiles()?.filter { it != file }?.forEach { it.delete() }
        if (!job.matches(file)) {
          file.delete()
          job.download(urls, partial) { percent ->
            if (!job.cancelled && context.hasActiveReactInstance())
              context.emitDeviceEvent("fanUpdateProgress", percent)
          }
          check(partial.renameTo(file))
        }
        verify(file, version, build)
        context.runOnUiQueueThread {
          try {
            if (job.cancelled) promise.reject("cancelled", "已取消下载")
            else promise.resolve(openInstaller(file))
          } catch (error: Exception) {
            promise.reject("installer_unavailable", error)
          } finally {
            active.compareAndSet(job, null)
          }
        }
      } catch (error: Exception) {
        partial.delete()
        file.delete()
        active.compareAndSet(job, null)
        val code = when {
          job.cancelled -> "cancelled"
          error.message == "invalid_apk" -> "invalid_apk"
          else -> "download_failed"
        }
        promise.reject(code, error)
      }
    }
  }

  private fun openInstaller(file: File): String {
    val activity = context.currentActivity ?: return "ready"
    if (context.lifecycleState != LifecycleState.RESUMED || activity.isFinishing || activity.isDestroyed)
      return "ready"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
      activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:${context.packageName}")))
      return "permission"
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", file)
    activity.startActivity(Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(uri, "application/vnd.android.package-archive")
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    })
    return "installer"
  }
}
