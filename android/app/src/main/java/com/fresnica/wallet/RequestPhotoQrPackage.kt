package com.fresnica.wallet

import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class RequestPhotoQrPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(RequestPhotoQrModule(reactContext), PresentationPreferencesModule(reactContext), DappNotificationModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<in Nothing, in Nothing>> =
      if (Build.VERSION.SDK_INT >= 36) listOf(
          EmbeddedPublicQrGalleryViewManager(),
          EmbeddedPublicQrGalleryViewManager(GalleryPurpose.MNEMONIC),
          EmbeddedPublicQrGalleryViewManager(GalleryPurpose.SECRET),
      ) else emptyList()
}
