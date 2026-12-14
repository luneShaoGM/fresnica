import { NativeModules, Platform } from 'react-native';
import { configureLockFrost, prepareLockFrost } from '../lockFrost';

const source = 'fresnica-frost-settings-home';
const target = NativeModules as Record<string, unknown>;
const originalAndroid = target.ScreenCaptureProtection;
const originalIos = target.PrivacyShield;

afterEach(() => {
  target.ScreenCaptureProtection = originalAndroid;
  target.PrivacyShield = originalIos;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test.each(['android', 'ios'] as const)(
  'only %s native bridge gets the chosen source without passing pixels across the bridge',
  async os => {
    jest.replaceProperty(Platform, 'OS', os);
    const module = {
      configureLockFrost: jest.fn(),
      prepareLockFrost: jest.fn(async () => {}),
    };
    target[os === 'android' ? 'ScreenCaptureProtection' : 'PrivacyShield'] = module;
    configureLockFrost(source);
    prepareLockFrost(source);
    configureLockFrost();
    expect(module.configureLockFrost).toHaveBeenLastCalledWith(null);
    expect(module.configureLockFrost).toHaveBeenCalledWith(source);
    expect(module.prepareLockFrost).toHaveBeenCalledWith(source);
  },
);

test('a missing, stalled or failing effect never blocks manual lock', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  target.ScreenCaptureProtection = undefined;
  expect(prepareLockFrost(source)).toBeUndefined();
  target.ScreenCaptureProtection = { prepareLockFrost: () => new Promise(() => {}) };
  expect(prepareLockFrost(source)).toBeUndefined();
  target.ScreenCaptureProtection = { prepareLockFrost: () => { throw new Error('bridge'); } };
  expect(prepareLockFrost(source)).toBeUndefined();
  target.ScreenCaptureProtection = { prepareLockFrost: () => Promise.reject(new Error('draw')) };
  expect(prepareLockFrost(source)).toBeUndefined();
});
