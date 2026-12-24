import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

type NativeCaptureProtection = Readonly<{
  startRecoveryCaptureProtection?: (owner: string) => Promise<boolean>;
  isRecoveryCaptureProtected?: (owner: string) => Promise<boolean>;
  stopRecoveryCaptureProtection?: (owner: string) => void;
  addListener?: (eventType: string) => void;
  removeListeners?: (count: number) => void;
}>;

let nextOwner = 0;

async function checkWithDeadline(operation: () => Promise<boolean | undefined> | undefined): Promise<boolean> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return (
      (await Promise.race([
        Promise.resolve().then(operation),
        new Promise<false>(resolve => {
          timeout = setTimeout(() => resolve(false), 2_000);
        }),
      ])) === true
    );
  } catch {
    return false;
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

export function startRecoveryCaptureProtection(onInterrupted: () => void) {
  const ios = Platform.OS === 'ios';
  const native = (
    ios ? NativeModules.PrivacyShield : Platform.OS === 'android' ? NativeModules.ScreenCaptureProtection : undefined
  ) as NativeCaptureProtection | undefined;
  const owner = `recovery-capture-${Date.now()}-${++nextOwner}`;
  let interrupted = false;
  let released = false;
  const listener =
    ios && native?.addListener && native.removeListeners
      ? new NativeEventEmitter({
          addListener: native.addListener.bind(native),
          removeListeners: native.removeListeners.bind(native),
        }).addListener('FresnicaRecoveryCaptureInterrupted', (event: unknown) => {
          if (
            released ||
            interrupted ||
            !event ||
            typeof event !== 'object' ||
            !('owner' in event) ||
            event.owner !== owner
          )
            return;
          interrupted = true;
          onInterrupted();
        })
      : undefined;
  const ready = checkWithDeadline(() =>
    !released && (!ios || listener) && native?.isRecoveryCaptureProtected && native.stopRecoveryCaptureProtection
      ? native.startRecoveryCaptureProtection?.(owner)
      : undefined,
  ).then(acknowledged => acknowledged && !released && !interrupted);
  return {
    ready,
    async canShow() {
      return (
        !released &&
        !interrupted &&
        (await checkWithDeadline(() => native?.isRecoveryCaptureProtected?.(owner))) &&
        !released &&
        !interrupted
      );
    },
    release() {
      if (released) return;
      released = true;
      listener?.remove();
      try {
        native?.stopRecoveryCaptureProtection?.(owner);
      } catch {
        // No native acknowledgement: keep the platform shield fail-closed.
      }
    },
  };
}
