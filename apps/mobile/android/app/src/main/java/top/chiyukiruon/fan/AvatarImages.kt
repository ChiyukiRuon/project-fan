package top.chiyukiruon.fan

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

internal object AvatarImages {
  private const val PREFIX = "data:image/jpeg;base64,"

  private fun jpeg(bitmap: Bitmap): String {
    val output = ByteArrayOutputStream()
    check(bitmap.compress(Bitmap.CompressFormat.JPEG, 92, output))
    return PREFIX + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
  }

  private fun process(promise: Promise, task: () -> Any) {
    thread(name = "FanAvatar") {
      try {
        promise.resolve(task())
      } catch (error: Exception) {
        promise.reject("image_failed", error)
      }
    }
  }

  private val temporaryPhotos = ConcurrentHashMap<String, File>()

  fun releasePlanPhoto(preview: String) {
    temporaryPhotos.remove(preview)?.deleteRecursively()
  }

  private fun save(image: Bitmap, directory: File, name: String): String {
    val file = File(directory, name)
    file.outputStream().use { check(image.compress(Bitmap.CompressFormat.JPEG, 90, it)) }
    return Uri.fromFile(file).toString()
  }

  fun read(resolver: ContentResolver, cacheDir: File, uri: Uri, original: Boolean, promise: Promise) = process(promise) {
    val result = Arguments.createMap()
    val image = thumbnail(resolver, uri)
    if (original) {
      val directory = File(cacheDir, "plan-" + java.util.UUID.randomUUID())
      check(directory.mkdir())
      try {
        val preview = save(image, directory, "preview.jpg")
        val longest = maxOf(256, image.width, image.height)
        val small = Bitmap.createScaledBitmap(image, maxOf(1, image.width * 256 / longest),
            maxOf(1, image.height * 256 / longest), true)
        result.putString("uri", uri.toString())
        result.putString("preview", preview)
        result.putString("thumbnail", save(small, directory, "thumbnail.jpg"))
        temporaryPhotos[preview] = directory
      } catch (error: Exception) {
        directory.deleteRecursively()
        throw error
      }
    } else {
      result.putString("uri", jpeg(image))
      result.putInt("width", image.width)
      result.putInt("height", image.height)
    }
    result
  }

  private fun thumbnail(resolver: ContentResolver, uri: Uri): Bitmap {
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri).use { BitmapFactory.decodeStream(it, null, options) }
    val longest = maxOf(options.outWidth, options.outHeight)
    require(options.outWidth > 0 && options.outHeight > 0)
    options.inJustDecodeBounds = false
    options.inSampleSize = 1
    while (longest / options.inSampleSize >= 3072) {
      options.inSampleSize *= 2
    }
    val bitmap = requireNotNull(resolver.openInputStream(uri).use {
      BitmapFactory.decodeStream(it, null, options)
    })
    val orientation = runCatching {
      resolver.openInputStream(uri)!!.use {
        ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)
      }
    }.getOrDefault(1)
    val scale = minOf(1f, 1536f / maxOf(bitmap.width, bitmap.height))
    val matrix = Matrix().apply {
      setScale(scale, scale)
      when (orientation) {
        3, 4 -> postRotate(180f)
        5, 6 -> postRotate(90f)
        7, 8 -> postRotate(-90f)
      }
      if (orientation in listOf(2, 4, 5, 7)) postScale(-1f, 1f)
    }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
  }

  fun crop(uri: String, x: Int, y: Int, size: Int, side: Int, promise: Promise) = process(promise) {
    val bytes = Base64.decode(uri.removePrefix(PREFIX), Base64.DEFAULT)
    val image = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
    val crop = Bitmap.createBitmap(image, x, y, size, size)
    require(side in 1..size)
    jpeg(Bitmap.createScaledBitmap(crop, side, side, true))
  }
}
