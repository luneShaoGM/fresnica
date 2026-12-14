import { NativeModules, Platform } from 'react-native';

type NativeFrost = Readonly<{
  configureLockFrost?: (source: string | null) => void;
  prepareLockFrost?: (source: string) => Promise<void>;
}>;

function bridge(): NativeFrost | undefined {
  return Platform.OS === 'ios'
    ? NativeModules.PrivacyShield
    : Platform.OS === 'android'
      ? NativeModules.ScreenCaptureProtection
      : undefined;
}

export function configureLockFrost(source?: string): void {
  bridge()?.configureLockFrost?.(source ?? null);
}

export function prepareLockFrost(source: string): void {
  try {
    bridge()?.prepareLockFrost?.(source).catch(() => undefined);
  } catch {
    // Missing or incompatible native bridge. The opaque lock still takes priority.
  }
}
