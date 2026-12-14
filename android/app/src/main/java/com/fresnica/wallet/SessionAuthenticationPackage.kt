package com.fresnica.wallet

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class SessionAuthenticationPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(SessionAuthenticationModule(context), SensitiveClipboardModule(context), ScreenCaptureProtectionModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<in Nothing, in Nothing>> = listOf(LockBlurViewManager())
}
