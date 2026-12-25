import React from 'react';
import type { AppRuntimeState } from '../runtimeState';
import * as camera from '../navigation/cameraPermissionResume';


jest.mock('../leaseSessionServices', () => ({ leaseSessionServices: (services: unknown) => services }));
jest.mock('../../features/security/SessionUnlockScreen/SessionUnlockScreen', () => ({ SessionUnlockScreen: () => null }));

test('a granted recipient scanner cannot consume its one-shot return before the foreground bootstrap commit', () => {
  const returned = { scope: { kind: 'send-recipient', accountId: 'payer', selectedAccountId: 'payer',
    accountAddress: 'PUBLIC-FIXTURE', networkId: 'stellar-testnet' }, status: 'granted' } as const;
  const snapshot = { locked: false, foreground: true, revision: 1, backgroundRevision: 1, canLock: true };
  const session = { getSnapshot: () => snapshot, subscribe: jest.fn(), refreshInventory: jest.fn() };
  const memos: Array<{ deps: React.DependencyList; value: unknown }> = [];
  const refs: Array<{current: unknown}> = [];
  const effects: Array<() => unknown> = [];
  const layout: Array<() => unknown> = [];
  let memo = 0;
  let ref = 0;
  const refresh = jest.fn();
  jest.spyOn(React, 'useMemo').mockImplementation((make, deps) => {
    const i = memo++;
    if (!memos[i] || !deps?.every((v, j) => v === memos[i].deps[j])) memos[i] = { deps: deps ?? [], value: make() };
    return memos[i].value;
  });
  jest.spyOn(React, 'useRef').mockImplementation(initial => refs[ref++] ??= { current: initial });
  jest.spyOn(React, 'useSyncExternalStore').mockImplementation((_subscribe, read) => read());
  jest.spyOn(React, 'useEffect').mockImplementation(fn => { effects.push(fn); });
  jest.spyOn(React, 'useLayoutEffect').mockImplementation(fn => { layout.push(fn); });
  jest.spyOn(camera, 'cameraPermissionReturn').mockReturnValue({ returned });
  const { SessionGate } = require('../SessionGate') as typeof import('../SessionGate');
  const Child = (_props: {runtime: AppRuntimeState}) => null;
  try {
    const render = (revision: number) => {
      memo = 0; ref = 0; effects.length = 0; layout.length = 0;
      const runtime = { kind: 'ready', bootstrapRevision: revision, services: { applicationSession: session } } as unknown as AppRuntimeState;
      return SessionGate({ runtime, refresh, children: React.createElement(Child, { runtime }) });
    };
    expect(render(5)).toBeNull();
    // Commit the refresh epoch (the last layout effect is the native privacy cover).
    layout.slice(0, -1).forEach(fn => fn());
    effects.forEach(fn => fn());
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(render(5)).toBeNull();
    const tree = render(6);
    const fragment = (tree!.props as {children: React.ReactElement}).children;
    const child = (fragment.props as {children: React.ReactElement}).children;
    expect((child.props as {cameraPermissionResume: camera.CameraPermissionResume}).cameraPermissionResume.returned)
      .toEqual(returned);
    // A second permission cycle must not inherit the previous bootstrap acknowledgement.
    snapshot.foreground = false;
    snapshot.backgroundRevision += 1;
    snapshot.revision += 1;
    expect(render(6)).toBeNull();
    snapshot.foreground = true;
    expect(render(6)).toBeNull();
    layout.slice(0, -1).forEach(fn => fn());
    effects.forEach(fn => fn());
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(render(6)).toBeNull();
    expect(render(7)).not.toBeNull();
  } finally { jest.restoreAllMocks(); }
});
