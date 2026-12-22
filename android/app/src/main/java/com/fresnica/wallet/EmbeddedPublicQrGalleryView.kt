package com.fresnica.wallet

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.widget.photopicker.EmbeddedPhotoPickerClient
import android.widget.photopicker.EmbeddedPhotoPickerFeatureInfo
import android.widget.photopicker.EmbeddedPhotoPickerProviderFactory
import android.widget.photopicker.EmbeddedPhotoPickerSession
import androidx.annotation.RequiresApi
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.WritableMap
import com.facebook.react.common.LifecycleState
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.Executors
import java.util.concurrent.Future

private const val EMBEDDED_PICKER_SERVICE = "com.android.photopicker.core.embedded.EmbeddedService.BIND"

internal fun supportsEmbeddedPublicQrGallery(context: Context): Boolean =
    Build.VERSION.SDK_INT >= 36 &&
        context.packageManager.queryIntentServices(
            Intent(EMBEDDED_PICKER_SERVICE), PackageManager.MATCH_SYSTEM_ONLY,
        ).isNotEmpty()

@RequiresApi(36)
internal class EmbeddedPublicQrGalleryView(private val reactContext: ThemedReactContext) :
    SurfaceView(reactContext), SurfaceHolder.Callback, LifecycleEventListener {

  private class Lease(val activity: MainActivity, val retire: () -> Unit) {
    @Volatile var current = true
    var focusDeadline: Long? = null
    var focusTimer: Runnable? = null
    var surfaceDetached = false
    var reading = false
    var grantedSelection = false
    var session: EmbeddedPhotoPickerSession? = null
    var work: Future<*>? = null
    var scanner: BarcodeScanner? = null
    val grants = linkedSetOf<Uri>()
  }

  private var active = false
  private var finished = false
  private var returnCancelled = false
  private var lease: Lease? = null

  init {
    // The embedded system UI must be above the host surface to receive its
    // own input in this view's bounds. Keep its pixels out of screen capture.
    setZOrderOnTop(true)
    setSecure(true)
    holder.addCallback(this)
  }

  fun setGalleryActive(value: Boolean) {
    active = value
    if (value) openIfReady() else stop()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    reactContext.addLifecycleEventListener(this)
    openIfReady()
  }

  override fun onDetachedFromWindow() {
    stop()
    reactContext.removeLifecycleEventListener(this)
    super.onDetachedFromWindow()
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    val owner = lease
    if (hasWindowFocus) {
      if (returnCancelled && hostFocused()) {
        returnCancelled = false
        dispatch("cancelled")
      } else if (owner != null) {
        readCompletedSelection(owner)
      } else {
        openIfReady()
      }
    } else if (owner != null) {
      if (!ownsLease(owner) || owner.reading || owner.focusDeadline != null) {
        cancel()
        return
      }
      // A press may transfer input focus to the trusted embedded system
      // surface before its user-selection grant callback. Hide the surface
      // immediately; do not access the file or bridge while the host is unfocused.
      alpha = 0f
      owner.focusDeadline = SystemClock.uptimeMillis() + MAX_FOCUS_HANDOFF_MS
      val timer = Runnable { if (lease === owner) cancel() }
      owner.focusTimer = timer
      postDelayed(timer, MAX_FOCUS_HANDOFF_MS)
    }
  }

  override fun onHostResume() = openIfReady()
  override fun onHostPause() = stop()
  override fun onHostDestroy() = stop()
  override fun surfaceCreated(holder: SurfaceHolder) = openIfReady()
  override fun surfaceDestroyed(holder: SurfaceHolder) = stop()
  override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
    if (width > 0 && height > 0) {
      lease?.session?.let { runCatching { it.notifyResized(width, height) } }
      openIfReady()
    }
  }

  private fun hostResumed(): Boolean =
      active && isAttachedToWindow && isShown &&
          // ThemedReactContext forwards listeners, not the wrapped context's state.
          reactContext.reactApplicationContext.lifecycleState == LifecycleState.RESUMED

  private fun hostFocused(): Boolean =
      hostResumed() && hasWindowFocus() && reactContext.currentActivity?.hasWindowFocus() == true

  @Suppress("DEPRECATION")
  private fun openIfReady() {
    if (finished || !hostFocused() || lease != null || !holder.surface.isValid || width <= 0 || height <= 0) return
    val host = hostToken ?: return
    val displayId = display?.displayId ?: return
    val activity = reactContext.currentActivity as? MainActivity ?: return
    val retire = { cancel() }
    if (!activity.registerEmbeddedPublicGallery(retire)) return
    val owner = Lease(activity, retire)
    lease = owner
    try {
      EmbeddedPhotoPickerProviderFactory.create(reactContext).openSession(
          host, displayId, width, height,
          EmbeddedPhotoPickerFeatureInfo.Builder()
              .setMaxSelectionLimit(1)
              .setPreSelectedUris(emptyList())
              .setMimeTypes(listOf("image/*"))
              .build(),
          reactContext.mainExecutor,
          object : EmbeddedPhotoPickerClient {
            override fun onSessionOpened(session: EmbeddedPhotoPickerSession) {
              if (!ownsLease(owner) || !hostFocused()) {
                runCatching { session.close() }
                if (lease === owner) cancel()
                return
              }
              owner.session = session
              runCatching {
                setChildSurfacePackage(session.surfacePackage)
                session.notifyVisibilityChanged(true)
                session.notifyPhotoPickerExpanded(true)
              }.onFailure { finish("error") }
            }

            override fun onSessionError(error: Throwable) {
              if (ownsLease(owner)) finish("error")
            }

            override fun onUriPermissionGranted(uris: MutableList<Uri>) {
              if (!ownsLease(owner)) {
                revoke(owner.session, uris)
                return
              }
              if (uris.isEmpty()) return
              owner.grants.addAll(uris)
              if (owner.session == null || owner.grantedSelection || uris.size != 1) {
                finish("invalid")
                return
              }
              // In this fresh OS single-select session there are no preselected
              // images. The platform grants exactly the user-selected item;
              // some system builds omit onSelectionComplete for a single tap.
              owner.grantedSelection = true
              advanceOnceSelectionIsConfirmed(owner)
            }

            override fun onUriPermissionRevoked(uris: MutableList<Uri>) {
              owner.grants.removeAll(uris.toSet())
              if (ownsLease(owner) && (owner.reading || owner.grantedSelection)) cancel()
            }

            override fun onSelectionComplete() = Unit
          },
      )
    } catch (_: Exception) {
      finish("error")
    }
  }

  private fun ownsLease(owner: Lease): Boolean =
      owner.current && lease === owner && !finished && hostResumed() &&
          reactContext.currentActivity === owner.activity

  private fun advanceOnceSelectionIsConfirmed(owner: Lease) {
    if (!ownsLease(owner) || !owner.grantedSelection || owner.grants.isEmpty()) return
    if (owner.focusDeadline != null && !owner.surfaceDetached) {
      owner.surfaceDetached = true
      clearChildSurfacePackage()
    }
    readCompletedSelection(owner)
  }

  private fun readCompletedSelection(owner: Lease) {
    if (!ownsLease(owner) || !hostFocused() || !owner.grantedSelection || owner.reading || owner.grants.isEmpty()) return
    if (owner.focusDeadline?.let { SystemClock.uptimeMillis() >= it } == true) {
      cancel()
      return
    }
    owner.focusTimer?.let(::removeCallbacks)
    owner.focusTimer = null
    owner.focusDeadline = null
    val uri = owner.grants.singleOrNull()?.takeIf { it.scheme == ContentResolver.SCHEME_CONTENT }
    if (uri == null) {
      finish("invalid")
      return
    }
    owner.reading = true
    owner.work = decoder.submit {
      if (!owner.current) return@submit
      val bitmap = runCatching {
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(reactContext.contentResolver, uri)) { decoder, info, _ ->
          val side = maxOf(info.size.width, info.size.height)
          // Decode exactly the selected URI; bound the decoded bitmap and avoid disk copies.
          decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
          if (side > MAX_SIDE) decoder.setTargetSampleSize((side + MAX_SIDE - 1) / MAX_SIDE)
        }
      }.getOrNull()
      post {
        if (!ownsLease(owner) || !hostFocused()) {
          bitmap?.recycle()
          if (ownsLease(owner)) cancel()
          return@post
        }
        if (bitmap == null) {
          finish("error")
          return@post
        }
        val read = BarcodeScanning.getClient(
            BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build(),
        )
        owner.scanner = read
        read.process(InputImage.fromBitmap(bitmap, 0))
            .addOnCompleteListener { task ->
              try {
                if (ownsLease(owner) && hostFocused()) {
                  if (!task.isSuccessful) {
                    finish("error")
                  } else {
                    // A second binary QR with no text representation must also fail closed.
                    val values = task.result.map { it.rawValue }.distinct()
                    val value = values.singleOrNull()
                    if (value != null && CLASSIC_ADDRESS.matches(value)) finish("address", value)
                    else finish(if (values.isEmpty()) "empty" else "invalid")
                  }
                }
              } finally {
                if (owner.scanner === read) {
                  owner.scanner = null
                  read.close()
                }
                bitmap.recycle()
              }
            }
      }
    }
  }

  private fun revoke(session: EmbeddedPhotoPickerSession?, uris: Collection<Uri>) {
    if (session != null && uris.isNotEmpty()) runCatching { session.requestRevokeUriPermission(uris.toList()) }
  }

  private fun release() {
    val old = lease ?: return
    lease = null
    old.current = false
    old.focusTimer?.let(::removeCallbacks)
    old.activity.forgetEmbeddedPublicGallery(old.retire)
    clearChildSurfacePackage()
    old.work?.cancel(true)
    old.scanner?.close()
    old.scanner = null
    revoke(old.session, old.grants)
    old.grants.clear()
    runCatching { old.session?.close() }
  }

  private fun stop() {
    finished = true
    release()
  }

  private fun cancel() {
    if (finished) return
    val canDeliver = hostFocused()
    returnCancelled = !canDeliver && active && isAttachedToWindow
    stop()
    if (canDeliver) dispatch("cancelled")
  }

  private fun finish(result: String, address: String? = null) {
    if (finished) return
    if (!hostFocused()) {
      cancel()
      return
    }
    stop()
    dispatch(result, address)
  }

  private fun dispatch(result: String, address: String? = null) {
    if (!hostFocused()) return
    val surfaceId = UIManagerHelper.getSurfaceId(reactContext)
    UIManagerHelper.getEventDispatcherForReactTag(reactContext, id)
        ?.dispatchEvent(GalleryResultEvent(surfaceId, id, result, address))
  }

  private companion object {
    val CLASSIC_ADDRESS = Regex("^G[A-Z2-7]{55}$")
    val decoder = Executors.newSingleThreadExecutor()
    const val MAX_SIDE = 2048
    const val MAX_FOCUS_HANDOFF_MS = 500L
  }
}

private class GalleryResultEvent(surfaceId: Int, tag: Int, private val result: String, private val address: String?) :
    Event<GalleryResultEvent>(surfaceId, tag) {
  override fun getEventName(): String = NAME
  override fun getEventData(): WritableMap = Arguments.createMap().apply {
    putString("status", result)
    if (address != null) putString("address", address)
  }

  companion object {
    const val NAME = "topGalleryResult"
  }
}

@RequiresApi(36)
internal class EmbeddedPublicQrGalleryViewManager : SimpleViewManager<EmbeddedPublicQrGalleryView>() {
  override fun getName(): String = "FresnicaEmbeddedPublicQrGallery"
  override fun createViewInstance(context: ThemedReactContext) = EmbeddedPublicQrGalleryView(context)
  override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any> =
      mapOf(GalleryResultEvent.NAME to mapOf("registrationName" to "onGalleryResult"))

  @ReactProp(name = "active", defaultBoolean = false)
  fun setActive(view: EmbeddedPublicQrGalleryView, value: Boolean) = view.setGalleryActive(value)
}
