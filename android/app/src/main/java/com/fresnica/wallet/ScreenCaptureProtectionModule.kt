package com.fresnica.wallet

import android.view.Choreographer
import android.view.Window
import android.view.WindowManager
import com.facebook.react.bridge.*
import com.facebook.react.interfaces.ExtraWindowEventListener

class ScreenCaptureProtectionModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context), LifecycleEventListener, ExtraWindowEventListener {
  @Volatile private var resumed = context.lifecycleState == com.facebook.react.common.LifecycleState.RESUMED
  private var globalRequired = true
  private var hostGeneration = 0
  private var invalidated = false
  private data class RecoveryOwner(val window: Window, val generation: Int)
  private val recoveryOwners = mutableMapOf<String, RecoveryOwner>()

  init {
    context.addLifecycleEventListener(this)
    context.addExtraWindowEventListener(this)
  }
  override fun getName() = "ScreenCaptureProtection"
  private fun applyProtection(window: Window) {
    if (invalidated || globalRequired || !resumed || recoveryOwners.isNotEmpty()) {
      window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    } else {
      window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
  }

  @ReactMethod fun setProtected(required: Boolean, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val window = context.currentActivity?.window
      if (window == null || invalidated || (!required && !resumed)) { promise.resolve(false); return@runOnUiThread }
      globalRequired = required
      applyProtection(window)
      promise.resolve(true)
    }
  }

  @ReactMethod fun startRecoveryCaptureProtection(owner: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val window = context.currentActivity?.window
      if (window == null || invalidated || !resumed || recoveryOwners.containsKey(owner)) {
        promise.resolve(false)
        return@runOnUiThread
      }
      recoveryOwners[owner] = RecoveryOwner(window, hostGeneration)
      applyProtection(window)
      // Allow the secure Activity window to reach the compositor before reveal.
      Choreographer.getInstance().postFrameCallback {
        Choreographer.getInstance().postFrameCallback { promise.resolve(isRecoveryProtected(owner)) }
      }
    }
  }

  private fun isRecoveryProtected(owner: String): Boolean {
    val window = context.currentActivity?.window ?: return false
    return resumed && !invalidated && recoveryOwners[owner] == RecoveryOwner(window, hostGeneration) &&
      (window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0
  }

  @ReactMethod fun isRecoveryCaptureProtected(owner: String, promise: Promise) {
    UiThreadUtil.runOnUiThread { promise.resolve(isRecoveryProtected(owner)) }
  }

  @ReactMethod fun stopRecoveryCaptureProtection(owner: String) {
    UiThreadUtil.runOnUiThread {
      if (!recoveryOwners.containsKey(owner)) return@runOnUiThread
      // The caller has committed blank/unmounted content. Keep the flag through
      // the next draw as well, so a previously submitted surface cannot be captured.
      Choreographer.getInstance().postFrameCallback {
        Choreographer.getInstance().postFrameCallback {
          recoveryOwners.remove(owner)
          context.currentActivity?.window?.let(::applyProtection)
        }
      }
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
  override fun onHostResume() { resumed = true; globalRequired = true; protect() }
  override fun onHostPause() { resumed = false; hostGeneration++; protect() }
  override fun onHostDestroy() { resumed = false; hostGeneration++; protect(); AppLockFrost.configure(null) }
  override fun invalidate() {
    resumed = false
    UiThreadUtil.runOnUiThread {
      invalidated = true
      recoveryOwners.clear()
      protect()
      AppLockFrost.configure(null)
      context.removeExtraWindowEventListener(this)
    }
    context.removeLifecycleEventListener(this)
    super.invalidate()
  }
}
