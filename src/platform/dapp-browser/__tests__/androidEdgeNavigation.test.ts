import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

import { subscribeAndroidDappEdgeNavigation } from '../androidEdgeNavigation';

const subscribe = jest.fn();
const unsubscribe = jest.fn();
const platform = Platform.OS;
const version = Platform.Version;

function setAndroidVersion(value: number) {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  Object.defineProperty(Platform, 'Version', { configurable: true, value });
}

beforeEach(() => {
  setAndroidVersion(36);
  NativeModules.DappEdgeNavigation = { subscribe, unsubscribe };
  subscribe.mockClear();
  unsubscribe.mockClear();
});

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: platform });
  Object.defineProperty(Platform, 'Version', { configurable: true, value: version });
  delete NativeModules.DappEdgeNavigation;
});

it('leaves older Android and builds without the bridge on system Back', () => {
  setAndroidVersion(35);
  expect(subscribeAndroidDappEdgeNavigation(jest.fn())).toBeUndefined();
  setAndroidVersion(36);
  delete NativeModules.DappEdgeNavigation;
  expect(subscribeAndroidDappEdgeNavigation(jest.fn())).toBeUndefined();
  expect(subscribe).not.toHaveBeenCalled();
});

it('dispatches only to the matching live route and does not replay an old commit', () => {
  const first = jest.fn();
  const clearFirst = subscribeAndroidDappEdgeNavigation(first)!;
  const oldToken = subscribe.mock.calls[0][0];
  DeviceEventEmitter.emit('fresnicaDappEdgeNavigation', `${oldToken}:forward`);
  expect(first).toHaveBeenCalledTimes(1);
  clearFirst();
  clearFirst();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(unsubscribe).toHaveBeenCalledWith(oldToken);

  const second = jest.fn();
  const clearSecond = subscribeAndroidDappEdgeNavigation(second)!;
  try {
    const token = subscribe.mock.calls[1][0];
    DeviceEventEmitter.emit('fresnicaDappEdgeNavigation', `${oldToken}:forward`);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    DeviceEventEmitter.emit('fresnicaDappEdgeNavigation', `${token}:forward`);
    expect(second).toHaveBeenCalledWith('forward');
    DeviceEventEmitter.emit('fresnicaDappEdgeNavigation', `${token}:back`);
    expect(second).toHaveBeenLastCalledWith('back');
    DeviceEventEmitter.emit('fresnicaDappEdgeNavigation', `${token}:up`);
    expect(second).toHaveBeenCalledTimes(2);
  } finally {
    clearSecond();
  }
});
