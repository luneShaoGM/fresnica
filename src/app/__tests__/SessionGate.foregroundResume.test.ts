import type { ForegroundResume } from '../navigation/foregroundResume';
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

test('rebuilds the session on background, holds a safe location when unlocked, and drops it on lock', () => {
  const destination = { kind: 'fex', returnTab: 'home' } as const;
  let useMemoCall = 0;
  const memos: Array<{ dependencies: React.DependencyList; value: unknown }> = [];
  const spies = [
    jest.spyOn(React, 'useRef').mockImplementation(initial => ({ current: initial })),
    jest.spyOn(React, 'useMemo').mockImplementation((factory, dependencies) => {
      const index = useMemoCall++;
      const previous = memos[index];
      if (previous && dependencies?.every((value, i) => value === previous.dependencies[i])) return previous.value;
      const value = factory();
      memos[index] = { dependencies: dependencies ?? [], value };
      return value;
    }),
    jest.spyOn(React, 'useSyncExternalStore').mockImplementation((_subscribe, read) => read()),
    jest.spyOn(React, 'useEffect').mockImplementation(() => {}),
    jest.spyOn(React, 'useLayoutEffect').mockImplementation(() => {}),
  ];
  const { SessionGate } = require('../SessionGate') as typeof import('../SessionGate');
  try {
    let snapshot = { locked: false, foreground: true, revision: 0, backgroundRevision: 0, canLock: true };
    const session = {
      getSnapshot: () => snapshot,
      subscribe: jest.fn(),
      lock: jest.fn(),
    };
    let runtime = { kind: 'ready', services: { applicationSession: session } } as unknown as AppRuntimeState;
    const render = () => {
      useMemoCall = 0;
      return SessionGate({ runtime, refresh: jest.fn(), children: React.createElement(Child, { runtime }) });
    };
    const readChild = (tree: React.ReactElement | null) => {
      const fragment = (tree?.props as { children?: React.ReactElement } | undefined)?.children;
      const child = (fragment?.props as { children?: React.ReactElement } | undefined)?.children;
      return { key: fragment?.key, resume: (child?.props as { foregroundResume?: ForegroundResume } | undefined)?.foregroundResume };
    };
    const fresh = readChild(render());
    fresh.resume?.capture(destination);
    snapshot = { ...snapshot, foreground: false, revision: 1, backgroundRevision: 1 };
    expect(render()).toBeNull();
    fresh.resume?.capture(undefined);
    snapshot = { ...snapshot, foreground: true };
    const resumed = readChild(render());
    expect(resumed.key).not.toBe(fresh.key);
    expect(resumed.resume?.destination).toEqual(destination);
    fresh.resume?.capture(undefined);
    expect(readChild(render()).resume?.destination).toEqual(destination);
    snapshot = { ...snapshot, foreground: false, revision: 2, backgroundRevision: 2 };
    expect(render()).toBeNull();
    snapshot = { ...snapshot, foreground: true };
    expect(readChild(render()).resume?.destination).toEqual(destination);

    snapshot = { ...snapshot, locked: true, revision: 2 };
    expect(readChild(render()).resume).toBeUndefined();
    snapshot = { ...snapshot, locked: false, revision: 3 };
    expect(readChild(render()).resume?.destination).toBeUndefined();
    readChild(render()).resume?.capture(destination);
    expect(readChild(render()).resume?.destination).toEqual(destination);
    runtime = { kind: 'ready', services: { applicationSession: { ...session } } } as unknown as AppRuntimeState;
    expect(readChild(render()).resume?.destination).toBeUndefined();
  } finally {
    spies.forEach(spy => spy.mockRestore());
  }
});
