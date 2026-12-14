@file:Suppress("DEPRECATION")

package com.fresnica.wallet

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.os.Build
import android.renderscript.Allocation
import android.renderscript.Element
import android.renderscript.RenderScript
import android.renderscript.ScriptIntrinsicBlur
import android.view.View
import android.view.Window
import android.widget.ImageView
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.util.ReactFindViewUtil
import java.util.Collections
import java.util.WeakHashMap
import kotlin.math.roundToInt

// The navigator is destroyed on lock. Freeze only a filtered drawing of the
// visible, opted-in page. No window screenshot, JS pixels or persistent cache.
internal object AppLockFrost {
  private const val BLUR_AMOUNT = 20
  private const val MAX_EDGE = 640
  private val allowed = setOf(
    "fresnica-frost-home", "fresnica-frost-activity", "fresnica-frost-dapps",
    "fresnica-frost-settings-home", "fresnica-frost-general-settings",
    "fresnica-frost-language-settings", "fresnica-frost-theme-settings",
    "fresnica-frost-privacy-settings", "fresnica-frost-terms", "fresnica-frost-about"
  )
  private var source: String? = null
  private var frame: Pair<String, Bitmap>? = null
  private val dialogs = Collections.newSetFromMap(WeakHashMap<Window, Boolean>())

  fun configure(id: String?) {
    source = id?.takeIf(allowed::contains)
    frame = null
  }

  fun dialogOpened(window: Window) {
    dialogs.add(window)
    frame = null
  }

  fun dialogClosed(window: Window) {
    dialogs.remove(window)
  }

  fun capture(root: View, expectedSource: String? = source) {
    frame = null
    val id = source ?: return
    if (id != expectedSource || dialogs.isNotEmpty()) return
    val view = ReactFindViewUtil.findView(root, id) ?: return
    if (!view.isAttachedToWindow || !view.isShown || !view.getGlobalVisibleRect(Rect()) ||
        view.width < 1 || view.height < 1) return

    // Work in display units so high-density screens keep the same softness.
    val ratio = minOf(1f / (1.5f * view.resources.displayMetrics.density),
        MAX_EDGE.toFloat() / maxOf(view.width, view.height))
    val width = (view.width * ratio).roundToInt()
    val height = (view.height * ratio).roundToInt()
    if (minOf(width, height) < 32) return
    val filtered = runCatching { blur(view, width, height) }.getOrNull() ?: return
    frame = id to filtered
  }

  // Same intrinsic and radius scale on all supported Android versions.
  private fun blur(view: View, width: Int, height: Int): Bitmap {
    val drawing = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    try {
      val canvas = Canvas(drawing)
      canvas.scale(width.toFloat() / view.width, height.toFloat() / view.height)
      view.draw(canvas)
      val rs = RenderScript.createMultiContext(view.context.applicationContext,
          RenderScript.ContextType.NORMAL, RenderScript.CREATE_FLAG_NONE, Build.VERSION.SDK_INT)
      try {
        val input = Allocation.createFromBitmap(rs, drawing)
        val output = Allocation.createTyped(rs, input.type)
        val filter = ScriptIntrinsicBlur.create(rs, Element.U8_4(rs))
        filter.setRadius(BLUR_AMOUNT * 0.8f)
        filter.setInput(input)
        filter.forEach(output)
        return Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { output.copyTo(it) }
      } finally {
        rs.destroy()
      }
    } finally {
      drawing.eraseColor(0)
      drawing.recycle()
    }
  }

  fun take(expectedSource: String?): Bitmap? {
    val value = frame?.takeIf { it.first == expectedSource }?.second
    configure(null)
    return value
  }
}

internal class LockBlurViewManager : SimpleViewManager<ImageView>() {
  override fun getName() = "FresnicaLockBlur"
  override fun createViewInstance(context: ThemedReactContext) = ImageView(context).apply {
    scaleType = ImageView.ScaleType.FIT_XY
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  @ReactProp(name = "sourceId")
  fun show(view: ImageView, sourceId: String?) {
    view.setImageBitmap(AppLockFrost.take(sourceId))
  }

  override fun onDropViewInstance(view: ImageView) {
    view.setImageDrawable(null)
    super.onDropViewInstance(view)
  }
}
