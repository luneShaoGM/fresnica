import { NativeModules, Platform } from 'react-native';

export async function setScreenCaptureProtection(required: boolean): Promise<void> {
  const result =
    Platform.OS === 'android'
      ? await NativeModules.ScreenCaptureProtection?.setProtected?.(required)
      : Platform.OS === 'ios'
        ? await NativeModules.PrivacyShield?.setCaptureProtected?.(required)
        : true;
  if (result !== true) throw new Error('screen-protection-unavailable');
}
