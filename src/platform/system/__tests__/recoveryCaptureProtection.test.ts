import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { startRecoveryCaptureProtection } from '../recoveryCaptureProtection';

const native = NativeModules as Record<string, unknown>;
const originalAndroid = native.ScreenCaptureProtection;
const originalApple = native.PrivacyShield;
const platform = Object.getOwnPropertyDescriptor(Platform, 'OS');

afterEach(() => {
  if (originalAndroid === undefined) delete native.ScreenCaptureProtection;
  else native.ScreenCaptureProtection = originalAndroid;
  if (originalApple === undefined) delete native.PrivacyShield;
  else native.PrivacyShield = originalApple;
  if (platform) Object.defineProperty(Platform, 'OS', platform);
  jest.useRealTimers();
});

it('fails closed if the native APK does not support a recovery protection lease', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  native.ScreenCaptureProtection = { setProtected: jest.fn() };
  const lease = startRecoveryCaptureProtection(jest.fn());
  await expect(lease.ready).resolves.toBe(false);
  await expect(lease.canShow()).resolves.toBe(false);
  lease.release();
});

it('does not show while native protection acknowledgement is stalled', async () => {
  jest.useFakeTimers();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  const start = jest.fn((_owner: string) => new Promise<boolean>(() => {}));
  const stop = jest.fn();
  native.ScreenCaptureProtection = {
    startRecoveryCaptureProtection: start,
    isRecoveryCaptureProtected: jest.fn(async () => false),
    stopRecoveryCaptureProtection: stop,
  };
  const lease = startRecoveryCaptureProtection(jest.fn());
  await Promise.resolve();
  await jest.advanceTimersByTimeAsync(2_000);
  await expect(lease.ready).resolves.toBe(false);
  lease.release();
  expect(stop).toHaveBeenCalledWith(start.mock.calls[0][0]);
});

it('retires only the interrupted Apple owner and does not re-expose it on a late response', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  const interrupted = jest.fn();
  let completeCheck!: (available: boolean) => void;
  const start = jest.fn(async (_owner: string) => true);
  const check = jest.fn(
    () =>
      new Promise<boolean>(resolve => {
        completeCheck = resolve;
      }),
  );
  const stop = jest.fn();
  const nativeListener = jest.fn();
  const removeListener = jest.fn();
  native.PrivacyShield = {
    startRecoveryCaptureProtection: start,
    isRecoveryCaptureProtected: check,
    stopRecoveryCaptureProtection: stop,
    addListener: nativeListener,
    removeListeners: removeListener,
  };
  const lease = startRecoveryCaptureProtection(interrupted);
  await expect(lease.ready).resolves.toBe(true);
  const owner = start.mock.calls[0][0];
  DeviceEventEmitter.emit('FresnicaRecoveryCaptureInterrupted', { owner: 'other-owner' });
  expect(interrupted).not.toHaveBeenCalled();
  const pending = lease.canShow();
  await Promise.resolve();
  DeviceEventEmitter.emit('FresnicaRecoveryCaptureInterrupted', { owner });
  completeCheck(true);
  await expect(pending).resolves.toBe(false);
  expect(interrupted).toHaveBeenCalledTimes(1);
  await expect(lease.canShow()).resolves.toBe(false);
  lease.release();
  lease.release();
  expect(stop).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledWith(owner);
  expect(removeListener).toHaveBeenCalledTimes(1);
});
