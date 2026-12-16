package com.fresnica.wallet

import android.app.ActivityManager
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "Fresnica"

  override fun onCreate(savedInstanceState: Bundle?) {
    supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
  }

  override fun onPause() {
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    // Dispatch host pause (including session retirement) before cosmetic work.
    super.onPause()
    AppLockFrost.capture(window.decorView)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      // Recents uses a system-generated blank card under FLAG_SECURE.
      // Match its bars to the card without changing the live window.
      val night = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
      val previewColor = getColor(
        if (night == Configuration.UI_MODE_NIGHT_YES) android.R.color.black else android.R.color.white
      )
      setTaskDescription(ActivityManager.TaskDescription.Builder()
        .setLabel(getString(R.string.app_name))
        .setIcon(R.mipmap.ic_launcher)
        .setBackgroundColor(previewColor)
        .setStatusBarColor(previewColor)
        .setNavigationBarColor(previewColor)
        .build())
    }
  }

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
