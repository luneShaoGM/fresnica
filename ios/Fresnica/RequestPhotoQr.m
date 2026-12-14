#import <React/RCTBridgeModule.h>
#import <React/RCTViewManager.h>

@interface RCT_EXTERN_MODULE(FresnicaLockBlurManager, RCTViewManager)
RCT_EXPORT_VIEW_PROPERTY(sourceId, NSString)
@end

@interface RCT_EXTERN_MODULE(RequestPhotoQr, NSObject)

RCT_EXTERN_METHOD(pickQr:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end

// The cover is owned by the native app lifecycle; JavaScript can only reveal while active.
@interface RCT_EXTERN_MODULE(PrivacyShield, NSObject)
RCT_EXTERN_METHOD(setCaptureProtected:(BOOL)required resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(readState:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(configureLockFrost:(NSString * _Nullable)source)
RCT_EXTERN_METHOD(prepareLockFrost:(NSString *)source resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(reveal:(double)expectedGeneration resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end

@interface RCT_EXTERN_MODULE(PresentationPreferences, NSObject)
RCT_EXTERN_METHOD(pickPalette:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(cancelPalette)
RCT_EXTERN_METHOD(impact)
@end
