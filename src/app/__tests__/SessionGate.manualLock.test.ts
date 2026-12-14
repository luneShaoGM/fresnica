import React from 'react';
import type { AppRuntimeState } from '../runtimeState';

jest.mock('../leaseSessionServices', () => ({ leaseSessionServices: (services: unknown) => services }));
jest.mock('../../features/security/SessionUnlockScreen/SessionUnlockScreen', () => ({
  SessionUnlockScreen: () => null,
}));
jest.mock('../../platform/system/privacyShield', () => ({
  readNativePrivacyState: jest.fn(),
  revealForegroundSurface: jest.fn(),
}));

function Child(_props: Readonly<{ runtime: AppRuntimeState }>) {
  return null;
}

test('manual lock revokes access in the same turn and retires the old page callback', () => {
  const frost = require('../../platform/system/lockFrost') as typeof import('../../platform/system/lockFrost');
  const spies = [
    jest.spyOn(frost, 'configureLockFrost').mockImplementation(() => {}),
    jest.spyOn(frost, 'prepareLockFrost').mockImplementation(() => {}),
    jest.spyOn(React, 'useRef').mockImplementation(initial => ({ current: initial })),
    jest.spyOn(React, 'useMemo').mockImplementation(factory => factory()),
    jest.spyOn(React, 'useSyncExternalStore').mockImplementation((_subscribe, read) => read()),
    jest.spyOn(React, 'useEffect').mockImplementation(() => {}),
    jest.spyOn(React, 'useLayoutEffect').mockImplementation(() => {}),
  ];
  try {
    const { SessionGate } = require('../SessionGate') as typeof import('../SessionGate');
    const snapshot = { locked: false, foreground: true, revision: 0, backgroundRevision: 0, canLock: true };
    const session = {
      getSnapshot: () => snapshot,
      subscribe: jest.fn(),
      lock: jest.fn(() => { snapshot.locked = true; snapshot.revision += 1; }),
    };
    const runtime = { kind: 'ready', services: { applicationSession: session } } as unknown as AppRuntimeState;
    const tree = SessionGate({ runtime, refresh: jest.fn(), children: React.createElement(Child, { runtime }) });
    const provider = tree!.props as {
      value: { lock(): void };
      children: React.ReactElement<{ children: React.ReactElement<{ onLockSurface(id: string): void }> }>;
    };
    const capture = provider.children.props.children.props.onLockSurface;
    capture('fresnica-frost-settings-home');
    provider.value.lock();
    expect(snapshot.locked).toBe(true);
    expect(frost.prepareLockFrost).toHaveBeenCalledWith('fresnica-frost-settings-home');
    capture('fresnica-frost-home');
    provider.value.lock();
    expect(frost.configureLockFrost).toHaveBeenCalledTimes(1);
    expect(session.lock).toHaveBeenCalledTimes(1);
  } finally {
    spies.forEach(spy => spy.mockRestore());
  }
});
