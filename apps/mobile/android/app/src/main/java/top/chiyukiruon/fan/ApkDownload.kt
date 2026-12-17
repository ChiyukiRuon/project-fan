package top.chiyukiruon.fan

import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.Callable
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

internal class ApkDownload(private val size: Long, private val sha256: String) {
  private val client = OkHttpClient.Builder()
      .followSslRedirects(false)
      .connectTimeout(10, TimeUnit.SECONDS)
      .readTimeout(20, TimeUnit.SECONDS)
      .callTimeout(15, TimeUnit.MINUTES)
      .build()

  @Volatile var cancelled = false
    private set

  fun cancel() {
    cancelled = true
    client.dispatcher.cancelAll()
  }

  private fun save(response: Response, file: File, progress: (Int) -> Unit) {
    val body = response.body ?: throw IOException()
    if (response.code != 200 || body.contentLength() !in listOf(-1L, size)) throw IOException()
    val buffer = ByteArray(64 * 1024)
    var total = 0L
    var last = -1
    val digest = MessageDigest.getInstance("SHA-256")
    val input = body.byteStream()
    file.outputStream().use { output ->
      while (true) {
        if (cancelled) throw IOException()
        val count = input.read(buffer)
        if (count < 0) break
        total += count
        if (total > size) throw IOException()
        output.write(buffer, 0, count)
        digest.update(buffer, 0, count)
        val percent = (total * 100 / size).toInt()
        if (percent != last) {
          progress(percent)
          last = percent
        }
      }
    }
    if (total != size || digest.hex() != sha256) throw IOException("invalid_apk")
  }

  fun matches(file: File): Boolean {
    if (!file.isFile || file.length() != size) return false
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(64 * 1024)
      while (!cancelled) {
        val count = input.read(buffer)
        if (count < 0) return digest.hex() == sha256
        digest.update(buffer, 0, count)
      }
    }
    return false
  }

  private fun MessageDigest.hex() = digest().joinToString("") { "%02x".format(it) }

  fun download(urls: List<String>, file: File, progress: (Int) -> Unit) {
    val calls = urls.map { client.newCall(Request.Builder().url(it).build()) }
    val selected = AtomicReference<Call>()
    val workers = Executors.newFixedThreadPool(calls.size)
    try {
      // 比较实际到达的首段内容。获胜连接沿用已缓冲的数据，不再重新请求整个文件。
      workers.invokeAny(calls.map { call ->
        Callable {
          if (cancelled) throw IOException()
          call.execute().use { response ->
            if (response.code != 200) throw IOException()
            val length = minOf(size, 256 * 1024L)
            val bytes = response.peekBody(length).bytes()
            if (bytes.size.toLong() != length || bytes[0] != 0x50.toByte() || bytes[1] != 0x4b.toByte())
              throw IOException()
            if (!selected.compareAndSet(null, call)) throw IOException()
            calls.filter { it !== call }.forEach { it.cancel() }
            save(response, file, progress)
          }
        }
      })
    } catch (error: ExecutionException) {
      val winner = selected.get() ?: throw IOException(error)
      if (cancelled) throw IOException()
      // 选中的线路中途断开或摘要不符时，另一条线路从头重试一次。
      val fallback = calls.first { it !== winner }.clone()
      fallback.execute().use { save(it, file, progress) }
    } finally {
      workers.shutdownNow()
      if (cancelled) file.delete()
    }
  }
}
