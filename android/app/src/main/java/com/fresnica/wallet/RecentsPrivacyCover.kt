package com.fresnica.wallet

import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.view.View
import android.view.ViewTreeObserver
import android.view.Window

/**
 * Overview can keep drawing a live task after it loses input, without pausing its Activity.
 * Paint over owned windows, not the React tree: no wallet drawing, touch targets or session changes.
 */
internal class RecentsPrivacyCover(private val activityWindow: Window) {
  private var resumed = false
  private var topResumed = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
  private val windows = LinkedHashMap<Window, Layer>()

  init {
    watch(activityWindow)
  }

  fun watch(window: Window) {
    if (windows.containsKey(window)) return
    windows[window] = Layer(window.decorView)
    update()
  }

  fun forget(window: Window) {
    windows.remove(window)?.close()
    update()
  }

  fun onResume() {
    resumed = true
    update()
  }

  fun onPause() {
    resumed = false
    update()
  }

  fun onTopResumedActivityChanged(isTopResumed: Boolean) {
    topResumed = isTopResumed
    update()
  }

  fun close() {
    windows.values.forEach(Layer::close)
    windows.clear()
  }

  private fun update() {
    // Own RN dialogs have a separate focused Window. Opening one must not obscure its contents
    // (or its parent underneath); losing focus from that window to Overview must obscure both.
    val cover = !resumed || !topResumed || windows.values.none { it.decor.hasWindowFocus() }
    val color = backgroundColor(activityWindow.decorView.resources.configuration)
    windows.values.forEach { it.show(cover, color) }
  }

  private inner class Layer(val decor: View) {
    private val fill = ColorDrawable()
    private var covered = false
    private val focusListener = ViewTreeObserver.OnWindowFocusChangeListener { update() }
    private val layoutListener = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
      fill.setBounds(0, 0, decor.width, decor.height)
    }

    init {
      decor.viewTreeObserver.addOnWindowFocusChangeListener(focusListener)
      decor.addOnLayoutChangeListener(layoutListener)
    }

    fun show(visible: Boolean, color: Int) {
      if (visible) fill.color = color
      if (covered == visible) return
      covered = visible
      if (visible) {
        fill.setBounds(0, 0, decor.width, decor.height)
        decor.overlay.add(fill)
      } else {
        decor.overlay.remove(fill)
      }
    }

    fun close() {
      decor.viewTreeObserver.removeOnWindowFocusChangeListener(focusListener)
      decor.removeOnLayoutChangeListener(layoutListener)
      decor.overlay.remove(fill)
    }
  }

  companion object {
    fun backgroundColor(configuration: Configuration): Int {
      val night = configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
      return if (night == Configuration.UI_MODE_NIGHT_YES) Color.BLACK else Color.WHITE
    }
  }
}
