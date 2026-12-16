package com.fresnica.wallet

import android.app.ActivityManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory

class MainActivity : ReactActivity() {
  internal var recentsPrivacy: RecentsPrivacyCover? = null
    private set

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
    recentsPrivacy?.onTopResumedActivityChanged(isTopResumedActivity)
  }

  override fun onPause() {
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
}
