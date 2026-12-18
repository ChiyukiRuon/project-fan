package top.chiyukiruon.fan

import android.content.ContentResolver
import android.content.ContentValues
import android.os.Build
import android.provider.MediaStore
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
import java.net.URL
import javax.net.ssl.HttpsURLConnection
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
    thread(name = "FanImage") {
      try {
        promise.resolve(task())
      } catch (error: Exception) {
        promise.reject("image_failed", error)
      }
    }
  }

  private val selections = ConcurrentHashMap<String, Uri>()
  private val temporaryPhotos = ConcurrentHashMap<String, File>()

  fun selected(uris: List<Uri>) = Arguments.createArray().apply {
    for (uri in uris) {
      val id = java.util.UUID.randomUUID().toString()
      selections[id] = uri
      pushString(id)
    }
  }

  fun releasePlanPhoto(id: String) {
    selections.remove(id)
    temporaryPhotos.remove(id)?.deleteRecursively()
  }

  private fun save(image: Bitmap, directory: File, name: String): String {
    val file = File(directory, name)
    file.outputStream().use { check(image.compress(Bitmap.CompressFormat.JPEG, 90, it)) }
    return Uri.fromFile(file).toString()
  }

  fun readAvatar(resolver: ContentResolver, uri: Uri, promise: Promise) = process(promise) {
    val image = thumbnail(resolver, uri)
    Arguments.createMap().apply {
      putString("uri", jpeg(image))
      putInt("width", image.width)
      putInt("height", image.height)
    }
  }

  fun preparePlanPhoto(resolver: ContentResolver, cacheDir: File, id: String, promise: Promise) = process(promise) {
    val uri = requireNotNull(selections.remove(id))
    val image = thumbnail(resolver, uri)
    val directory = File(cacheDir, "plan-$id")
    check(directory.mkdir())
    temporaryPhotos[id] = directory
    val longest = maxOf(256, image.width, image.height)
    val small = Bitmap.createScaledBitmap(image, maxOf(1, image.width * 256 / longest),
        maxOf(1, image.height * 256 / longest), true)
    Arguments.createMap().apply {
      putString("uri", uri.toString())
      putString("preview", save(image, directory, "preview.jpg"))
      putString("thumbnail", save(small, directory, "thumbnail.jpg"))
    }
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

  fun savePlanPhoto(resolver: ContentResolver, url: String, promise: Promise) = process(promise) {
    check(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
    val connection = URL(url).openConnection() as HttpsURLConnection
    try {
      connection.connectTimeout = 15000
      connection.readTimeout = 30000
      connection.instanceFollowRedirects = false
      check(connection.responseCode == 200)
      val mime = connection.contentType.substringBefore(';')
      check(mime.startsWith("image/"))
      val name = requireNotNull(Uri.parse(url).lastPathSegment)
      val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "fan-$name")
        put(MediaStore.Images.Media.MIME_TYPE, mime)
        put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Fan")
        put(MediaStore.Images.Media.IS_PENDING, 1)
      }
      val uri = requireNotNull(resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values))
      try {
        val bytes = connection.inputStream.use { input ->
          requireNotNull(resolver.openOutputStream(uri)).use { output -> input.copyTo(output) }
        }
        check(bytes > 0 && (connection.contentLengthLong < 0 || connection.contentLengthLong == bytes))
        values.clear()
        values.put(MediaStore.Images.Media.IS_PENDING, 0)
        check(resolver.update(uri, values, null, null) == 1)
        true
      } catch (error: Exception) {
        resolver.delete(uri, null, null)
        throw error
      }
    } finally {
      connection.disconnect()
    }
  }

  fun crop(uri: String, x: Int, y: Int, size: Int, side: Int, promise: Promise) = process(promise) {
    val bytes = Base64.decode(uri.removePrefix(PREFIX), Base64.DEFAULT)
    val image = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
    val crop = Bitmap.createBitmap(image, x, y, size, size)
    require(side in 1..size)
    jpeg(Bitmap.createScaledBitmap(crop, side, side, true))
  }
}
