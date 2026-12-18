package top.chiyukiruon.fan

import android.content.Intent
import android.net.Uri
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia
import androidx.browser.auth.AuthTabIntent
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.bridge.Promise
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  private var imageRequest: Promise? = null
  private val photoPicker = registerForActivityResult(PickVisualMedia()) { uri ->
    val request = imageRequest
    imageRequest = null
    if (request != null) {
      if (uri == null) request.resolve(null)
      else AvatarImages.readAvatar(contentResolver, uri, request)
    }
  }

  private val planPhotoPicker = registerForActivityResult(PickMultipleVisualMedia()) { uris ->
    val request = imageRequest
    imageRequest = null
    request?.resolve(AvatarImages.selected(uris))
  }

  fun pickImage(original: Boolean, promise: Promise) {
    check(imageRequest == null)
    val request = PickVisualMediaRequest(PickVisualMedia.ImageOnly)
    imageRequest = promise
    try {
      if (original) planPhotoPicker.launch(request) else photoPicker.launch(request)
    } catch (error: Exception) {
      imageRequest = null
      throw error
    }
  }

  private var authorization: Promise? = null
  private var cancelled = false
  private val launcher = AuthTabIntent.registerActivityResultLauncher(this) { result ->
    when (result.resultCode) {
      AuthTabIntent.RESULT_OK -> {
        val uri = result.resultUri
        if (uri != null && authorization == null) {
          // Android may recreate the app before the authorization result arrives.
          val callback = Intent(Intent.ACTION_VIEW, uri)
          intent = callback
          super.onNewIntent(callback)
        } else {
          authorization?.resolve(uri?.toString())
        }
        authorization = null
      }
      AuthTabIntent.RESULT_CANCELED -> cancelled = true
      else -> {
        authorization?.reject("auth_failed", "登录未完成")
        authorization = null
      }
    }
  }

  fun openAuthTab(tab: AuthTabIntent, url: Uri, scheme: String, promise: Promise) {
    check(authorization == null)
    tab.launch(launcher, url, scheme)
    authorization = promise
  }

  // Custom Tabs fallback delivers the redirect via an intent and reports a cancelled result.
  override fun onNewIntent(intent: Intent) {
    if (intent.hasExtra("planId")) {
      setIntent(intent)
      FanPush.signal("fanPushOpen")
    }
    val uri = intent.data
    if (authorization != null && uri?.scheme == packageName && uri.host == "auth" && uri.path == "/callback") {
      authorization?.resolve(uri.toString())
      authorization = null
    } else {
      super.onNewIntent(intent)
    }
  }

  override fun onResume() {
    super.onResume()
    if (cancelled) {
      cancelled = false
      authorization?.resolve(null)
      authorization = null
    }
  }

  override fun getMainComponentName(): String = "Fan"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
