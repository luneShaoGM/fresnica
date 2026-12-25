import {
  createCameraPermissionResume,
  createCameraScanHandoff,
  cameraPermissionReturn,
  cameraPermissionInitialState,
  cameraPermissionScopeIsCurrent,
  type CameraPermissionScope,
} from '../cameraPermissionResume';

const scope = { kind: 'send-recipient' as const, accountId: 'payer', accountAddress: 'GPAYER', selectedAccountId: 'original', networkId: 'stellar-testnet' };
const open = { foreground: true, locked: false, revision: 7, backgroundRevision: 3 };
const background = { ...open, foreground: false, revision: 8, backgroundRevision: 4 };
const resumed = { ...background, foreground: true };

function setup() {
  let state = open;
  let complete: (result: { status: 'granted' | 'denied' | 'blocked'; canRestore: boolean }) => void = () => {};
  const native = jest.fn(() => new Promise<Parameters<typeof complete>[0]>(resolve => { complete = resolve; }));
  const store = createCameraPermissionResume(() => state, native);
  return {
    store, native,
    read: () => cameraPermissionReturn(store.getSnapshot(), state),
    move: (next: typeof open) => { state = next; },
    finish: (...args: Parameters<typeof complete>) => complete(...args),
  };
}

it.each(['granted', 'denied', 'blocked'] as const)('restores an empty recipient route only on a confirmed system %s', async status => {
  const s = setup();
  const result = s.store.request(scope);
  expect(s.read()).toEqual({});
  s.move(background);
  expect(s.read()).toEqual({});
  s.move(resumed);
  expect(s.read()).toEqual({ waiting: true });
  s.finish({ status, canRestore: true });
  await expect(result).resolves.toBe(status);
  expect(s.read()).toEqual({ returned: { scope, status } });
  expect(cameraPermissionInitialState({ scope, status })).toMatchObject({
    routes: [{ state: { routes: [{ state: { routes: [{ name: 'home' },
      { name: 'send-form', params: { accountId: 'payer', resumeRecipient: true } }] } }] } }],
  });
  s.store.retire();
  expect(s.read()).toEqual({});
});

it.each([
  { title: 'actual departure', current: resumed, canRestore: false },
  { title: 'already granted/no pause', current: open, canRestore: true },
  { title: 'second background', current: { ...resumed, revision: 9, backgroundRevision: 5 }, canRestore: true },
  { title: 'session lock', current: { ...resumed, locked: true, revision: 9 }, canRestore: true },
])('does not restore on $title', async ({ current, canRestore }) => {
  const s = setup();
  const result = s.store.request(scope);
  s.move(current);
  s.finish({ status: 'granted', canRestore });
  await result;
  expect(s.read()).toEqual({});
  expect(s.store.getSnapshot()).toBeUndefined();
});

it('ignores duplicate requests and a late result after the old attempt retired', async () => {
  const s = setup();
  const result = s.store.request(scope);
  await expect(s.store.request(scope)).resolves.toBe('denied');
  expect(s.native).toHaveBeenCalledTimes(1);
  s.store.retire();
  s.move(resumed);
  s.finish({ status: 'granted', canRestore: true });
  await result;
  expect(s.read()).toEqual({});
});

it.each<[CameraPermissionScope, string, object]>([
  [{ ...scope, kind: 'send-asset', asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' } }, 'home',
    { name: 'send-form', params: { accountId: scope.accountId, initialAsset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' } } }],
  [{ ...scope, kind: 'request-scan' }, 'home',
    { name: 'request', params: { accountId: scope.accountId, initialScan: true, resumeScanPermission: 'denied' } }],
  [{ networkId: scope.networkId, kind: 'add-contact' }, 'settings',
    { name: 'address-book', params: { resumeAddContact: true } }],
  [{ ...scope, kind: 'activity-contact', operationId: 'ledger-operation' }, 'activity',
    { name: 'operation-details', params: { accountId: scope.accountId, operationId: 'ledger-operation' } }],
  [{ networkId: scope.networkId, kind: 'account-import', origin: 'home', mode: 'import-secret' }, 'home',
    { name: 'add-account', params: { resumeImportMode: 'import-secret' } }],
  [{ networkId: scope.networkId, kind: 'account-import', origin: 'settings', mode: 'import-mnemonic' }, 'settings',
    { name: 'add-account', params: { resumeImportMode: 'import-mnemonic' } }],
  [{ networkId: scope.networkId, kind: 'home-watch-only' }, 'home',
    { name: 'add-account', params: { resumeWatchOnly: true } }],
  [{ networkId: scope.networkId, kind: 'settings-watch-only' }, 'settings',
    { name: 'add-account', params: { resumeWatchOnly: true } }],
])('restores only the allowed empty destination after a confirmed permission return: %j', async (destination, tab, route) => {
  const s = setup();
  const result = s.store.request(destination);
  s.move(resumed);
  s.finish({ status: 'denied', canRestore: true });
  await result;
  expect(s.read()).toEqual({ returned: { scope: destination, status: 'denied' } });
  const initial = cameraPermissionInitialState({ scope: destination, status: 'denied' });
  expect(initial.routes[0].state?.routes[0].name).toBe(tab);
  expect(initial.routes[0].state?.routes[0].state?.routes.at(-1)).toEqual(route);
});

it('rejects stale network, account selection, changed identity, and newly read-only Send', () => {
  type Account = Parameters<typeof cameraPermissionScopeIsCurrent>[1]['accounts'][number];
  const account = {
    id: scope.accountId, address: scope.accountAddress, networkId: scope.networkId,
    hidden: false, identityKind: 'classic',
  } as Account;
  const current = { networkId: scope.networkId, selectedAccountId: scope.selectedAccountId, accounts: [account],
    isWatchOnly: () => false };
  expect(cameraPermissionScopeIsCurrent(scope, current)).toBe(true);
  expect(cameraPermissionScopeIsCurrent(scope, { ...current, networkId: 'stellar-mainnet' })).toBe(false);
  expect(cameraPermissionScopeIsCurrent(scope, { ...current, selectedAccountId: 'another' })).toBe(false);
  expect(cameraPermissionScopeIsCurrent(scope, { ...current, accounts: [{ ...account, hidden: true }] })).toBe(false);
  expect(cameraPermissionScopeIsCurrent(scope, { ...current, accounts: [{ ...account, address: 'REPLACED' }] })).toBe(false);
  expect(cameraPermissionScopeIsCurrent(scope, { ...current, isWatchOnly: () => true })).toBe(false);
  expect(cameraPermissionScopeIsCurrent({ ...scope, kind: 'send-asset', asset: { kind: 'native' } },
    { ...current, isWatchOnly: () => true })).toBe(false);
  expect(cameraPermissionScopeIsCurrent({ ...scope, kind: 'request-scan' }, { ...current, isWatchOnly: () => true })).toBe(true);
  expect(cameraPermissionScopeIsCurrent({ ...scope, kind: 'activity-contact', operationId: 'id' },
    { ...current, selectedAccountId: 'another' })).toBe(false);
  expect(cameraPermissionScopeIsCurrent({ kind: 'add-contact', networkId: 'stellar-mainnet' }, current)).toBe(false);
});

it('makes a single-use scanner handoff for the exact confirmed network/account/asset or import destination', () => {
  const pinned = { ...scope, kind: 'send-asset' as const, asset: { kind: 'credit' as const, code: 'USD', issuer: 'ISSUER' } };
  const handoff = createCameraScanHandoff({ scope: pinned, status: 'granted' });
  expect(handoff.claim(scope)).toBe(false);
  expect(handoff.claim({ ...pinned, asset: { kind: 'native' } })).toBe(false);
  expect(handoff.claim({ ...pinned, asset: { ...pinned.asset, issuer: 'OTHER' } })).toBe(false);
  expect(handoff.claim({ ...pinned, selectedAccountId: 'other' })).toBe(false);
  expect(handoff.claim({ ...pinned, networkId: 'other' })).toBe(false);
  expect(handoff.claim(pinned)).toBe(true);
  expect(handoff.claim(pinned)).toBe(false);
  const path = { kind: 'account-import' as const, networkId: 'n', origin: 'settings' as const, mode: 'import-secret' as const };
  const form = createCameraScanHandoff({ scope: path, status: 'granted' });
  expect(form.claim({ ...path, origin: 'home' })).toBe(false);
  expect(form.claim({ ...path, mode: 'import-mnemonic' })).toBe(false);
  expect(form.claim(path)).toBe(true);
  for (const status of ['denied', 'blocked', 'unavailable'] as const) {
    expect(createCameraScanHandoff({ scope, status }).claim(scope)).toBe(false);
  }
  let time = 10;
  const stale = createCameraScanHandoff({ scope, status: 'granted' }, () => time);
  time += 30_000;
  expect(stale.claim(scope)).toBe(false);
  const left = createCameraScanHandoff({ scope, status: 'granted' });
  left.retire();
  expect(left.claim(scope)).toBe(false);
});

it('returns a granted pinned asset scan to the recipient step without restoring transaction data', () => {
  const src = { ...scope, kind: 'send-asset' as const, asset: { kind: 'native' as const } };
  const state = cameraPermissionInitialState({ scope: src, status: 'granted' });
  expect(state.routes[0].state?.routes[0].state?.routes.at(-1)?.params).toEqual({
    accountId: src.accountId, initialAsset: src.asset, resumeRecipient: true,
  });
});
