package com.fresnica.wallet

import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.util.TypedValue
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
    windows[window] = Layer(window.decorView, window === activityWindow)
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

  private inner class Layer(val decor: View, branded: Boolean) {
    private val fill = if (branded) PrivacyCoverDrawable(decor.context) else ColorDrawable()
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

  /**
   * Draw only static brand assets over the existing fully opaque cover.
   * This does not change focus policy, touch handling, or capture protection.
   */
  private class PrivacyCoverDrawable(private val context: Context) : ColorDrawable() {
    private val logo = context.getDrawable(R.mipmap.ic_launcher_round)?.mutate()
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textAlign = Paint.Align.CENTER
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }

    override fun draw(canvas: Canvas) {
      super.draw(canvas)
      val density = context.resources.displayMetrics.density
      val width = bounds.width().toFloat()
      val height = bounds.height().toFloat()
      if (width < 120 * density || height < 120 * density) return
      val iconSize = minOf(56 * density, width / 4, height / 3)
      val gap = 12 * density
      val padding = 16 * density
      val label = context.getString(R.string.privacy_cover_active)
      text.color = if (color == Color.BLACK) 0xffd1d5db.toInt() else 0xff475569.toInt()
      text.textSize = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_SP, 14f, context.resources.displayMetrics,
      )
      // Fit the status line in narrow/small windows rather than clipping it.
      val labelWidth = text.measureText(label)
      if (labelWidth > width - 2 * padding) text.textSize *= (width - 2 * padding) / labelWidth
      val metrics = text.fontMetrics
      val textHeight = metrics.descent - metrics.ascent
      if (iconSize + gap + textHeight + 2 * padding > height) return

      val cx = bounds.exactCenterX()
      val top = bounds.exactCenterY() - (iconSize + gap + textHeight) / 2
      logo?.let {
        it.setBounds(
          (cx - iconSize / 2).toInt(), top.toInt(),
          (cx + iconSize / 2).toInt(), (top + iconSize).toInt(),
        )
        it.draw(canvas)
      }
      canvas.drawText(label, cx, top + iconSize + gap - metrics.ascent, text)
    }
  }

  companion object {
    fun backgroundColor(configuration: Configuration): Int {
      val night = configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
      return if (night == Configuration.UI_MODE_NIGHT_YES) Color.BLACK else Color.WHITE
    }
  }
}
