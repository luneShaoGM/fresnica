package com.fresnica.wallet

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableMap
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage

class RequestPhotoQrModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ActivityEventListener {
  private var pending: Promise? = null

  init {
    reactContext.addActivityEventListener(this)
  }

  override fun getName(): String = NAME

  override fun getConstants(): Map<String, Any> =
      mapOf(
          "embeddedPublicQrGallery" to supportsEmbeddedPublicQrGallery(reactApplicationContext),
          "embeddedRecoveryQrGalleryV1" to supportsEmbeddedPublicQrGallery(reactApplicationContext),
      )

  @ReactMethod
  fun takeRecoveryQr(ticket: String, kind: String, promise: Promise) {
    // RN receives no URI or secret via its UI/event channel. Retrieval is
    // scoped to a still-focused view and atomically retires this result.
    UiThreadUtil.runOnUiThread { promise.resolve(RecoveryQrHandoff.take(ticket, kind)) }
  }

  @ReactMethod
  fun requestCameraPrompt(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val activity = reactApplicationContext.currentActivity as? MainActivity
      if (activity == null) {
        promise.reject("request-camera-permission-failed", "No foreground activity")
      } else {
        activity.requestCameraPrompt { status, canRestore ->
          promise.resolve(Arguments.createMap().apply {
            putString("status", status)
            putBoolean("canRestore", canRestore)
          })
        }
      }
    }
  }

  @ReactMethod
  fun pickQr(promise: Promise) {
    if (pending != null) {
      promise.reject(FAILURE, FAILURE, null)
      return
    }
    val intent =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          Intent(MediaStore.ACTION_PICK_IMAGES).apply {
            type = "image/*"
            // The default contract selects one item. EXTRA_PICK_IMAGES_MAX is only valid for multi-select.
          }
        } else {
          Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
          }
        }
    pending = promise
    val started =
        try {
          reactApplicationContext.startActivityForResult(intent, REQUEST_CODE, null)
        } catch (_: Exception) {
          false
        }
    if (!started) {
      pending = null
      promise.reject(FAILURE, FAILURE, null)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST_CODE || pending == null) return
    if (resultCode != Activity.RESULT_OK || data == null) {
      resolve(status = "cancelled")
      return
    }
    val uri = data.data
    if (uri == null) {
      resolve(status = "empty")
      return
    }
    readQr(uri)
  }

  override fun onNewIntent(intent: Intent) = Unit

  private fun readQr(uri: Uri) {
    val image =
        try {
          InputImage.fromFilePath(reactApplicationContext, uri)
        } catch (_: Exception) {
          reject()
          return
        }
    val options = BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build()
    BarcodeScanning.getClient(options)
        .process(image)
        .addOnSuccessListener { barcodes ->
          val value = barcodes.firstOrNull()?.rawValue
          if (value.isNullOrEmpty()) resolve(status = "empty") else resolve(status = "found", value = value)
        }
        .addOnFailureListener { reject() }
  }

  private fun resolve(status: String, value: String? = null) {
    val promise = pending ?: return
    pending = null
    val payload: WritableMap = Arguments.createMap()
    payload.putString("status", status)
    if (value != null) payload.putString("value", value)
    promise.resolve(payload)
  }

  private fun reject() {
    val promise = pending ?: return
    pending = null
    promise.reject(FAILURE, FAILURE, null)
  }

  private companion object {
    const val NAME = "RequestPhotoQr"
    const val REQUEST_CODE = 41009
    const val FAILURE = "request-photo-qr-failed"
  }
}

// Main thread only. Short-lived memory, never persistent. Only a random ticket
// travels in the RN event; every attempt must match the originating view/mode.
internal object RecoveryQrHandoff {
  private class Entry(val id: String, val mode: String, val read: () -> String?)
  private var pending: Entry? = null

  fun offer(id: String, mode: String, read: () -> String?) { pending = Entry(id, mode, read) }
  fun revoke(id: String) { if (pending?.id == id) pending = null }
  fun take(id: String, mode: String): String? {
    val entry = pending ?: return null
    if (entry.id != id || entry.mode != mode) return null
    pending = null
    return entry.read()
  }
}
