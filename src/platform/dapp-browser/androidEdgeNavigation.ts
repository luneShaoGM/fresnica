import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

type EdgeNavigationModule = Readonly<{
  subscribe(token: string): void;
  unsubscribe(token: string): void;
}>;

// Scope native events to this bridge lifetime, including a Metro reload.
const tokenPrefix = Math.random().toString(36).slice(2);
let nextToken = 0;

export function subscribeAndroidDappEdgeNavigation(onNavigation: (direction: 'back' | 'forward') => void): (() => void) | undefined {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 36) return;
  const native = NativeModules.DappEdgeNavigation as EdgeNavigationModule | undefined;
  if (typeof native?.subscribe !== 'function' || typeof native.unsubscribe !== 'function') return;
  const token = `${tokenPrefix}:${++nextToken}`;
  let active = true;
  const listener = DeviceEventEmitter.addListener('fresnicaDappEdgeNavigation', (owner: unknown) => {
    if (!active) return;
    if (owner === `${token}:forward`) onNavigation('forward');
    else if (owner === `${token}:back`) onNavigation('back');
  });
  native.subscribe(token);
  return () => {
    if (!active) return;
    active = false;
    listener.remove();
    native.unsubscribe(token);
  };
}
