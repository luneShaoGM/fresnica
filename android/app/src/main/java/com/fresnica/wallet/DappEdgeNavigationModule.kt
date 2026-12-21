package com.fresnica.wallet

import android.os.Build
import android.annotation.TargetApi
import android.view.WindowInsets
import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedDispatcher
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil

private const val EDGE_EVENT = "fresnicaDappEdgeNavigation"

@TargetApi(34)
internal class DappEdgeBackCallback(
  private val imeVisible: () -> Boolean,
  private val hideIme: () -> Unit,
  private val navigate: (String) -> Unit,
) : OnBackAnimationCallback {
  private var startedWithIme = false
  private var fromRight = false

  override fun onBackStarted(backEvent: BackEvent) {
    recordEdge(backEvent.swipeEdge == BackEvent.EDGE_RIGHT)
  }

  internal fun recordEdge(isRight: Boolean) {
    startedWithIme = imeVisible()
    fromRight = isRight
  }

  override fun onBackCancelled() {
    startedWithIme = false
    fromRight = false
  }

  override fun onBackInvoked() {
    val direction = if (fromRight) "forward" else "back"
    // A button has no start event. A gesture may outlive the keyboard it started on.
    val visible = imeVisible()
    val consumeForIme = startedWithIme || visible
    startedWithIme = false
    fromRight = false
    if (consumeForIme) {
      if (visible) hideIme()
      return
    }
    navigate(direction)
  }
}

class DappEdgeNavigationModule(
  private val context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context) {
  private var subscription: String? = null
  private var unregister: (() -> Unit)? = null
  @Volatile private var invalidated = false

  override fun getName() = "DappEdgeNavigation"

  @ReactMethod
  fun subscribe(token: String) {
    if (Build.VERSION.SDK_INT < 36) return
    UiThreadUtil.runOnUiThread {
      if (invalidated) return@runOnUiThread
      val activity = reactApplicationContext.currentActivity as? MainActivity ?: return@runOnUiThread
      clear()
      install(activity, token)
    }
  }

  @TargetApi(36)
  private fun install(activity: MainActivity, token: String) {
    val dispatcher = activity.onBackInvokedDispatcher
    val window = activity.window
    fun ownsEvent() = !invalidated && subscription == token && context.hasActiveReactInstance()
    val candidate = DappEdgeBackCallback(
      imeVisible = { window.decorView.rootWindowInsets?.isVisible(WindowInsets.Type.ime()) == true },
      hideIme = { if (ownsEvent()) window.insetsController?.hide(WindowInsets.Type.ime()) },
    ) { direction ->
      if (ownsEvent()) {
        context.emitDeviceEvent(EDGE_EVENT, "$token:$direction")
      }
    }
    subscription = token
    dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_OVERLAY, candidate)
    unregister = { dispatcher.unregisterOnBackInvokedCallback(candidate) }
  }

  @ReactMethod
  fun unsubscribe(token: String) {
    UiThreadUtil.runOnUiThread {
      if (subscription == token) clear()
    }
  }

  override fun invalidate() {
    invalidated = true
    UiThreadUtil.runOnUiThread { clear() }
    super.invalidate()
  }

  private fun clear() {
    subscription = null
    unregister?.invoke()
    unregister = null
  }
}
