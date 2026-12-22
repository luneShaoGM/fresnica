package com.fresnica.wallet

import android.Manifest
import android.app.ActivityManager
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.lifecycle.Lifecycle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory

class MainActivity : ReactActivity() {
  internal var recentsPrivacy: RecentsPrivacyCover? = null
    private set

  private var embeddedPublicGalleryRetire: (() -> Unit)? = null

  internal fun registerEmbeddedPublicGallery(retire: () -> Unit): Boolean {
    if (embeddedPublicGalleryRetire != null || !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
      return false
    }
    embeddedPublicGalleryRetire = retire
    return true
  }

  internal fun forgetEmbeddedPublicGallery(retire: () -> Unit) {
    if (embeddedPublicGalleryRetire === retire) embeddedPublicGalleryRetire = null
  }

  private fun retireEmbeddedPublicGallery() {
    val retire = embeddedPublicGalleryRetire
    embeddedPublicGalleryRetire = null
    retire?.invoke()
  }

  private var cameraPermissionRequest: CameraPermissionRequest? = null
  private data class CameraPermissionRequest(
    val complete: (String, Boolean) -> Unit,
    var paused: Boolean = false,
    var left: Boolean = false,
  )

  internal fun requestCameraPrompt(complete: (String, Boolean) -> Unit) {
    if (cameraPermissionRequest != null || !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
      complete("denied", false)
      return
    }
    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
      complete("granted", false)
      return
    }
    cameraPermissionRequest = CameraPermissionRequest(complete)
    try {
      requestPermissions(arrayOf(Manifest.permission.CAMERA), QR_CAMERA_PERMISSION)
    } catch (_: RuntimeException) {
      finishCameraPrompt("denied", false)
    }
  }

  private fun finishCameraPrompt(status: String, answered: Boolean) {
    val pending = cameraPermissionRequest ?: return
    cameraPermissionRequest = null
    pending.complete(status, answered && pending.paused && !pending.left)
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
    if (requestCode != QR_CAMERA_PERMISSION) {
      super.onRequestPermissionsResult(requestCode, permissions, grantResults)
      return
    }
    val answered = permissions.singleOrNull() == Manifest.permission.CAMERA && grantResults.size == 1
    finishCameraPrompt(
      if (!answered) "denied"
      else if (grantResults[0] == PackageManager.PERMISSION_GRANTED) "granted"
      else if (shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) "denied" else "blocked",
      answered,
    )
  }

  override fun onUserLeaveHint() {
    retireEmbeddedPublicGallery()
    // Android's own permission Activity triggers the initial leave hint
    // before pausing us. A later leave or stopping the host is not that hop.
    cameraPermissionRequest?.let { if (it.paused) it.left = true }
    super.onUserLeaveHint()
  }

  override fun onStop() {
    retireEmbeddedPublicGallery()
    // Do not keep JavaScript waiting if the user left instead of answering.
    // A later OS permission result cannot resume a retired recipient route.
    finishCameraPrompt("denied", false)
    super.onStop()
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "Fresnica"

  override fun onCreate(savedInstanceState: Bundle?) {
    supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    recentsPrivacy = RecentsPrivacyCover(window)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      setRecentsScreenshotEnabled(false)
      // The system owns the cached task card after the Activity stops. Match it to the live cover.
      updateRecentsCard()
    }
  }

  override fun onResume() {
    super.onResume()
    recentsPrivacy?.onResume()
  }

  override fun onTopResumedActivityChanged(isTopResumedActivity: Boolean) {
    super.onTopResumedActivityChanged(isTopResumedActivity)
    if (!isTopResumedActivity) retireEmbeddedPublicGallery()
    recentsPrivacy?.onTopResumedActivityChanged(isTopResumedActivity)
  }

  override fun onPause() {
    retireEmbeddedPublicGallery()
    cameraPermissionRequest?.paused = true
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    recentsPrivacy?.onPause()
    // Keep host retirement before the lock-frost capture. The Recents cover never samples pixels.
    super.onPause()
    AppLockFrost.capture(window.decorView)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) updateRecentsCard()
  }

  @android.annotation.TargetApi(Build.VERSION_CODES.TIRAMISU)
  private fun updateRecentsCard() {
    val color = RecentsPrivacyCover.backgroundColor(resources.configuration)
    setTaskDescription(ActivityManager.TaskDescription.Builder()
      .setLabel(getString(R.string.app_name))
      .setIcon(R.mipmap.ic_launcher)
      .setBackgroundColor(color)
      .setStatusBarColor(color)
      .setNavigationBarColor(color)
      .build())
  }

  override fun onDestroy() {
    finishCameraPrompt("denied", false)
    super.onDestroy()
    recentsPrivacy?.close()
    recentsPrivacy = null
  }

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  private companion object {
    const val QR_CAMERA_PERMISSION = 41010
  }
}
