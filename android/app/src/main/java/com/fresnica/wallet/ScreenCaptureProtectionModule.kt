package com.fresnica.wallet

import android.view.Window
import android.view.WindowManager
import com.facebook.react.bridge.*
import com.facebook.react.interfaces.ExtraWindowEventListener

class ScreenCaptureProtectionModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context), LifecycleEventListener, ExtraWindowEventListener {
  @Volatile private var resumed = context.lifecycleState == com.facebook.react.common.LifecycleState.RESUMED
  init {
    context.addLifecycleEventListener(this)
    context.addExtraWindowEventListener(this)
  }
  override fun getName() = "ScreenCaptureProtection"
  @ReactMethod fun setProtected(required: Boolean, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val window = context.currentActivity?.window
      if (window == null) { promise.resolve(false); return@runOnUiThread }
      if (required || !resumed) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      promise.resolve(required || resumed)
    }
  }
  @ReactMethod fun configureLockFrost(source: String?) {
    UiThreadUtil.runOnUiThread { AppLockFrost.configure(source) }
  }
  @ReactMethod fun prepareLockFrost(source: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      if (resumed) context.currentActivity?.window?.decorView?.let { AppLockFrost.capture(it, source) }
      promise.resolve(null)
    }
  }
  private fun protect() { context.currentActivity?.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE) }
  // Dialogs have independent windows; keep them protected even during the Activity's capture opt-out.
  override fun onExtraWindowCreate(window: Window) {
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    AppLockFrost.dialogOpened(window)
    (context.currentActivity as? MainActivity)?.recentsPrivacy?.watch(window)
  }
  override fun onExtraWindowDestroy(window: Window) {
    AppLockFrost.dialogClosed(window)
    (context.currentActivity as? MainActivity)?.recentsPrivacy?.forget(window)
  }
  override fun onHostResume() { resumed = true; protect() }
  override fun onHostPause() { resumed = false; protect() }
  override fun onHostDestroy() { resumed = false; protect(); AppLockFrost.configure(null) }
  override fun invalidate() {
    resumed = false
    UiThreadUtil.runOnUiThread {
      protect()
      AppLockFrost.configure(null)
      context.removeExtraWindowEventListener(this)
    }
    context.removeLifecycleEventListener(this)
    super.invalidate()
  }
}
