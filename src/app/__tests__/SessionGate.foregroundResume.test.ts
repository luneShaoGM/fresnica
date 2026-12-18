import type { SendResumeDestination, SendReviewResume } from '../navigation/sendReviewResume';
import type { ForegroundResume } from '../navigation/foregroundResume';
import type { LockResume } from '../navigation/lockDestination';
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

test('retires foreground resume on lock and restores only a same-session plain route after unlock', () => {
  const destination = { kind: 'fex', returnTab: 'home' } as const;
  const plainDestination = { tab: 'settings', page: 'theme-settings' } as const;
  const sendDestination: SendResumeDestination = {
    routeAccountId: 'source', payerId: 'source', payerAddress: 'GSENDER', selectedAccountId: 'source',
    networkId: 'stellar-testnet', draft: {
      asset: { kind: 'native', code: 'XLM' }, destination: 'GRECIPIENT', amount: '1', memoType: 'none', memoValue: '',
    }, expiresAtUnixSeconds: 500,
  };
  let useMemoCall = 0;
  const layoutEffects: Array<() => void | (() => void)> = [];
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
    jest.spyOn(React, 'useLayoutEffect').mockImplementation(effect => { layoutEffects.push(effect); }),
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
      layoutEffects.length = 0;
      const tree = SessionGate({ runtime, refresh: jest.fn(), children: React.createElement(Child, { runtime }) });
      // Commit only the lock-lifecycle bookkeeping, not the native cover effect.
      layoutEffects[0]?.();
      return tree;
    };
    const readChild = (tree: React.ReactElement | null) => {
      const fragment = (tree?.props as { children?: React.ReactElement } | undefined)?.children;
      const child = (fragment?.props as { children?: React.ReactElement } | undefined)?.children;
      const props = child?.props as { foregroundResume?: ForegroundResume; lockResume?: LockResume; sendReviewResume?: SendReviewResume } | undefined;
      return { key: fragment?.key, resume: props?.foregroundResume, lockResume: props?.lockResume, sendResume: props?.sendReviewResume };
    };
    const fresh = readChild(render());
    fresh.resume?.capture(destination);
    fresh.lockResume?.capture(plainDestination);
    fresh.sendResume?.capture(sendDestination);
    expect(readChild(render()).sendResume?.destination).toBeUndefined();
    expect(readChild(render()).lockResume?.destination).toBeUndefined();
    snapshot = { ...snapshot, foreground: false, revision: 1, backgroundRevision: 1 };
    expect(render()).toBeNull();
    fresh.resume?.capture(undefined);
    snapshot = { ...snapshot, foreground: true };
    const resumed = readChild(render());
    expect(resumed.key).not.toBe(fresh.key);
    expect(resumed.resume?.destination).toEqual(destination);
    expect(resumed.sendResume?.destination).toEqual(sendDestination);
    fresh.sendResume?.capture(undefined);
    expect(readChild(render()).sendResume?.destination).toEqual(sendDestination);
    resumed.sendResume?.capture(undefined);
    expect(readChild(render()).sendResume?.destination).toBeUndefined();
    resumed.sendResume?.capture(sendDestination);

    expect(resumed.lockResume?.destination).toBeUndefined();
    fresh.resume?.capture(undefined);
    expect(readChild(render()).resume?.destination).toEqual(destination);
    snapshot = { ...snapshot, foreground: false, revision: 2, backgroundRevision: 2 };
    expect(render()).toBeNull();
    snapshot = { ...snapshot, foreground: true };
    expect(readChild(render()).resume?.destination).toEqual(destination);

    snapshot = { ...snapshot, foreground: false, locked: true, revision: 3, backgroundRevision: 3 };
    expect(render()).toBeNull();
    snapshot = { ...snapshot, foreground: true };
    const locked = readChild(render());
    expect(locked.resume).toBeUndefined();
    expect(locked.sendResume).toBeUndefined();
    expect(locked.lockResume).toBeUndefined();
    fresh.lockResume?.capture({ tab: 'activity' });
    snapshot = { ...snapshot, locked: false, revision: 4 };
    const unlocked = readChild(render());
    expect(unlocked.resume?.destination).toBeUndefined();
    expect(unlocked.sendResume?.destination).toEqual(sendDestination);
    expect(unlocked.lockResume?.destination).toEqual(plainDestination);
    unlocked.lockResume?.capture(plainDestination);
    expect(readChild(render()).lockResume?.destination).toBeUndefined();
    readChild(render()).resume?.capture(destination);
    expect(readChild(render()).resume?.destination).toEqual(destination);
    snapshot = { ...snapshot, locked: true, revision: 5 };
    render();
    snapshot = { ...snapshot, locked: false, revision: 6 };
    runtime = { kind: 'ready', services: { applicationSession: { ...session } } } as unknown as AppRuntimeState;
    expect(readChild(render()).resume?.destination).toBeUndefined();
    expect(readChild(render()).sendResume?.destination).toBeUndefined();
    expect(readChild(render()).lockResume?.destination).toBeUndefined();
  } finally {
    spies.forEach(spy => spy.mockRestore());
  }
});
