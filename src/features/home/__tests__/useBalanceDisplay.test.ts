import React from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { NativeButton } from '@ui/components/NativeButton';
import { Button } from '@ui/components';
import { RefreshAction } from '@ui/components/RefreshAction';
import { HomeScreen } from '../HomeScreen';
import { InactiveAccountPanel } from '../components/InactiveAccountPanel';
import { NativeAssetRow } from '../components/AssetList';
import { NodeReadError } from '@capabilities/network/NodeReadError';
import { BalanceFreshnessNotice } from '../components/BalanceFreshnessNotice';
import type { AccountRecord } from '@capabilities/account/types';
import type { StellarAccountBalanceResult } from '@capabilities/stellar/types';
import { InMemoryBalanceCacheRepository } from '../../../platform/persistence/memory/InMemoryBalanceCacheRepository';
import {
  balancePartition,
  balanceSnapshot,
} from '../../../platform/persistence/__tests__/balanceCacheRepositoryContract';
import { useBalanceDisplay } from '../useBalanceDisplay';
import { matchingNativeBalance, useNativeBalanceBreakdown } from '../useNativeBalanceBreakdown';
import type { BalanceProductDependencies } from '@capabilities/balance/BalanceCacheHydration';
import type { NativeBalanceReader } from '@capabilities/balance/nativeBalanceBreakdown';
import type { StellarAccountStateResult } from '@capabilities/stellar/types';

type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void };
let mockSlots: Slot[] = [];
let mockCursor = 0;
let mockEffects: Array<() => void> = [];
const mockSameDeps = (a: readonly unknown[] | undefined, b: readonly unknown[]) =>
  a !== undefined && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useMemo: (factory: () => unknown) => factory(),
  useLayoutEffect: jest.fn(),
  useState: (initial: unknown) => {
    const index = mockCursor++;
    if (!mockSlots[index]) mockSlots[index] = { value: initial };
    return [
      mockSlots[index].value,
      (next: unknown) => {
        mockSlots[index].value = typeof next === 'function' ? next(mockSlots[index].value) : next;
      },
    ];
  },
  useRef: (value: unknown) => {
    const index = mockCursor++;
    if (!mockSlots[index]) mockSlots[index] = { value: { current: value } };
    return mockSlots[index].value;
  },
  useCallback: (callback: unknown, deps: readonly unknown[]) => {
    const index = mockCursor++;
    if (!mockSameDeps(mockSlots[index]?.deps, deps)) mockSlots[index] = { value: callback, deps };
    return mockSlots[index].value;
  },
  useEffect: (effect: () => (() => void) | undefined, deps: readonly unknown[]) => {
    const index = mockCursor++;
    if (mockSameDeps(mockSlots[index]?.deps, deps)) return;
    const previous = mockSlots[index]?.cleanup;
    mockSlots[index] = { deps };
    mockEffects.push(() => {
      previous?.();
      mockSlots[index].cleanup = effect();
    });
  },
}));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
}));

jest.mock('@fresnica/ui-native', () => ({ StateView: () => null, Button: () => null }));
jest.mock('@features/valuation/useXlmQuote', () => ({ useXlmQuote: () => undefined }));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => ({
  useLocalization: () => ({ t: (key: string) => key, formatDate: (date: Date) => date.toISOString() }),
}));

const accountA: AccountRecord = {
  id: 'a',
  networkId: 'stellar-testnet',
  address: 'GA',
  identityKind: 'classic',
  label: 'A',
  sortOrder: 0,
  hidden: false,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const active = (address = 'GA'): StellarAccountBalanceResult => ({
  status: 'active',
  address,
  balances: [{ kind: 'native', balance: '2.0000000' }],
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {
    resolve = done;
  });
  return { promise, resolve };
}
async function settle() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}
function setup() {
  const cache = new InMemoryBalanceCacheRepository();
  const gateway = { loadAccountBalances: jest.fn(async (address: string) => active(address)) };
  const deps = { cache, gateway, networkId: 'stellar-testnet', now: () => new Date('2026-10-26T01:00:00Z') };
  const useRender = (account = accountA, activeScreen = true, revision = 0) => {
    mockCursor = 0;
    return useBalanceDisplay(account, deps, activeScreen, revision);
  };
  const effects = () => {
    const pending = mockEffects;
    mockEffects = [];
    pending.forEach(effect => effect());
  };
  const dispose = () => mockSlots.forEach(slot => slot.cleanup?.());
  return { cache, gateway, deps, render: useRender, effects, dispose };
}

beforeEach(() => {
  mockSlots = [];
  mockCursor = 0;
  mockEffects = [];
});
describe('Balance display product lifecycle', () => {
  it('restores cache while loading and replaces it only with an accepted live snapshot', async () => {
    const current = setup();
    const response = deferred<StellarAccountBalanceResult>();
    current.cache.replaceSnapshot(balancePartition, balanceSnapshot());
    current.gateway.loadAccountBalances.mockReturnValueOnce(response.promise);
    current.render();
    current.effects();
    expect(current.render().state).toMatchObject({
      kind: 'ready',
      stale: true,
      refreshing: true,
      snapshot: balanceSnapshot().balance,
    });
    await settle();
    response.resolve(active());
    await settle();
    expect(current.render().state).toMatchObject({
      kind: 'ready',
      stale: false,
      refreshing: false,
      refreshFailed: false,
    });
    expect(current.cache.getSnapshot(balancePartition)?.balance).toMatchObject({
      balances: [{ balance: '2.0000000' }],
    });
  });
  it('tracks a silent revalidation separately and rejects a retained callback from a previous scope', async () => {
    const current = setup();
    const old = current.render();
    current.effects();
    await settle();
    const response = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(response.promise);
    current.render(accountA, true, 1);
    current.effects();
    expect(current.render(accountA, true, 1)).toMatchObject({
      revalidating: true,
      state: { kind: 'ready', refreshing: false, snapshot: { address: 'GA' } },
    });
    await settle();
    expect(old.refresh()).toBeUndefined();
    expect(current.gateway.loadAccountBalances).toHaveBeenCalledTimes(2);
    response.resolve(active());
    await settle();
    expect(current.render(accountA, true, 1).revalidating).toBe(false);
  });

  it('retains previous data/time on refresh failure, then retries through the same live loader', async () => {
    const current = setup();
    current.cache.replaceSnapshot(balancePartition, balanceSnapshot());
    current.gateway.loadAccountBalances.mockRejectedValueOnce(new Error('offline'));
    current.render();
    current.effects();
    await settle();
    const failed = current.render();
    expect(failed.state).toMatchObject({
      kind: 'ready',
      stale: true,
      refreshFailed: true,
      lastSuccessfulUpdateAt: balanceSnapshot().lastSuccessfulUpdateAt,
      snapshot: balanceSnapshot().balance,
    });
    failed.refresh();
    await settle();
    expect(current.render().state).toMatchObject({ kind: 'ready', stale: false, refreshFailed: false });
    expect(current.gateway.loadAccountBalances).toHaveBeenCalledTimes(2);
  });
  it('shows an error when no matching successful snapshot exists', async () => {
    const current = setup();
    current.gateway.loadAccountBalances.mockRejectedValueOnce(new Error('offline'));
    current.render();
    current.effects();
    await settle();
    expect(current.render().state).toMatchObject({ kind: 'error' });
    expect(current.cache.getSnapshot(balancePartition)).toBeUndefined();
  });
  it('does not present or write a previous account response after switching accounts', async () => {
    const current = setup();
    current.cache.replaceSnapshot(balancePartition, balanceSnapshot());
    const old = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(old.promise);
    current.render();
    current.effects();
    await settle();
    const accountB = { ...accountA, id: 'b', address: 'GB' };
    expect(current.render(accountB).state).toEqual({ kind: 'loading' });
    current.effects();
    await settle();
    old.resolve(active());
    await settle();
    expect(current.render(accountB).state).toMatchObject({ kind: 'ready', snapshot: { address: 'GB' } });
    expect(current.cache.getSnapshot(balancePartition)).toEqual(balanceSnapshot());
  });
  it('rejects the first A response after A → B → A even though the account matches again', async () => {
    const current = setup();
    const oldA = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(oldA.promise);
    current.render();
    current.effects();
    await settle();

    const accountB = { ...accountA, id: 'b', address: 'GB' };
    current.render(accountB);
    current.effects();
    await settle();
    current.render();
    current.effects();
    await settle();

    oldA.resolve({ status: 'active', address: 'GA', balances: [{ kind: 'native', balance: '99.0000000' }] });
    await settle();
    expect(current.render().state).toMatchObject({
      kind: 'ready', snapshot: { address: 'GA', balances: [{ balance: '2.0000000' }] },
    });
    expect(current.cache.getSnapshot(balancePartition)?.balance).toMatchObject({
      balances: [{ balance: '2.0000000' }],
    });
  });

  it('does not write a late result from the former network for the same address', async () => {
    const current = setup();
    const oldTestnet = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(oldTestnet.promise);
    current.render();
    current.effects();
    await settle();

    const accountMainnet = { ...accountA, networkId: 'stellar-mainnet' };
    const mainnetDeps = { ...current.deps, networkId: accountMainnet.networkId };
    const renderMainnet = () => {
      mockCursor = 0;
      return useBalanceDisplay(accountMainnet, mainnetDeps, true, 0);
    };
    expect(renderMainnet().state).toEqual({ kind: 'loading' });
    current.effects();
    await settle();
    oldTestnet.resolve({ status: 'active', address: 'GA', balances: [{ kind: 'native', balance: '99.0000000' }] });
    await settle();
    expect(renderMainnet().state).toMatchObject({
      kind: 'ready', snapshot: { balances: [{ balance: '2.0000000' }] },
    });
    expect(current.cache.getSnapshot(balancePartition)).toBeUndefined();
  });

  it('does not write after disposal or restart from a retained callback', async () => {
    const current = setup();
    const response = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(response.promise);
    const screen = current.render();
    current.effects();
    await settle();
    current.dispose();
    response.resolve(active());
    await settle();
    screen.refresh();
    await settle();
    expect(current.cache.getSnapshot(balancePartition)).toBeUndefined();
    expect(current.gateway.loadAccountBalances).toHaveBeenCalledTimes(1);
  });
  it('keeps a successful online result when cache writing fails', async () => {
    const current = setup();
    current.cache.replaceSnapshot = () => {
      throw new Error('disk-full');
    };
    current.render();
    current.effects();
    await settle();
    expect(current.render().state).toMatchObject({ kind: 'ready', stale: false, snapshot: { status: 'active' } });
  });
  it('replaces a previously active cache with an authoritative inactive result', async () => {
    const current = setup();
    current.cache.replaceSnapshot(balancePartition, balanceSnapshot());
    current.gateway.loadAccountBalances.mockResolvedValueOnce({ status: 'inactive', address: 'GA' });
    current.render();
    current.effects();
    await settle();
    expect(current.render().state).toMatchObject({ kind: 'ready', stale: false, snapshot: { status: 'inactive' } });
    expect(current.cache.getSnapshot(balancePartition)?.balance).toEqual({ status: 'inactive', address: 'GA' });
  });
  it('shows a manual refresh as busy while retaining a previously accepted balance', async () => {
    const current = setup();
    current.render();
    current.effects();
    await settle();
    const ready = current.render();
    const response = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(response.promise);

    const refresh = ready.refresh(undefined, true);
    expect(current.render().state).toMatchObject({
      kind: 'ready',
      refreshing: true,
      snapshot: { balances: [{ balance: '2.0000000' }] },
    });
    await settle();
    response.resolve(active());
    await refresh;
    expect(current.render().state).toMatchObject({ kind: 'ready', refreshing: false, stale: false });
  });

  it('clears manual refresh progress when a superseding background read fails', async () => {
    const current = setup();
    current.render();
    current.effects();
    await settle();

    current.gateway.loadAccountBalances.mockRejectedValueOnce(new Error('first failure'));
    await current.render().refresh();
    const failed = current.render().state;
    expect(failed).toMatchObject({ kind: 'ready', stale: true, refreshing: false, refreshFailed: true });

    const retired = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances
      .mockReturnValueOnce(retired.promise)
      .mockRejectedValueOnce(new Error('background failure'));
    const manual = current.render().refresh(undefined, true);
    await settle();
    expect(current.render().state).toMatchObject({ refreshing: true, refreshFailed: true });
    expect(current.gateway.loadAccountBalances).toHaveBeenCalledTimes(3);

    current.render(accountA, true, 1);
    current.effects();
    await settle();
    expect(current.gateway.loadAccountBalances).toHaveBeenCalledTimes(4);
    expect(current.render(accountA, true, 1).state).toEqual(failed);

    retired.resolve({ status: 'inactive', address: accountA.address });
    await manual;
    expect(current.render(accountA, true, 1).state).toEqual(failed);

    await current.render(accountA, true, 1).refresh(undefined, true);
    expect(current.render(accountA, true, 1).state).toMatchObject({
      kind: 'ready', stale: false, refreshing: false, refreshFailed: false,
    });
  });

  it('keeps a successful display steady when invalidated and rejects the older pending refresh', async () => {
    const current = setup();
    current.render();
    current.effects();
    await settle();
    const response = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(response.promise);
    current.render(accountA, true, 1);
    current.effects();
    await settle();
    expect(current.render(accountA, true, 1).state).toMatchObject({ kind: 'ready', stale: false, refreshing: false });
    current.render(accountA, true, 2);
    current.effects();
    await settle();
    response.resolve({ status: 'inactive', address: 'GA' });
    await settle();
    expect(current.render(accountA, true, 2).state).toMatchObject({
      kind: 'ready',
      stale: false,
      snapshot: { status: 'active' },
    });
  });
});

type ElementProps = {
  children?: React.ReactNode;
  refreshControl?: React.ReactNode;
  label?: string;
  disabled?: boolean;
  enabled?: boolean;
  refreshing?: boolean;
  busy?: boolean;
  onRefresh?: () => void;
  onPress?: () => void | Promise<void>;
};
function elements(node: React.ReactNode): React.ReactElement<ElementProps>[] {
  if (!React.isValidElement<ElementProps>(node)) return [];
  return [node, ...React.Children.toArray(node.props.children).flatMap(elements)];
}
function homeFrame(current: ReturnType<typeof setup>, revision = 0, onManualRefresh = async () => {}) {
  mockCursor = 0;
  const fundAccount = jest.fn();
  const root = HomeScreen({
    account: accountA,
    selectableAccounts: [accountA],
    isWatchOnlyAccount: () => false,
    balanceDependencies: current.deps,
    friendbotDependencies: { networkId: 'stellar-testnet', gateway: { fundAccount } },
    canSign: true,
    onSelectAccount: jest.fn(),
    onAddAccount: jest.fn(),
    onSend: jest.fn(),
    onManageAssets: jest.fn(),
    onOpenAsset: jest.fn(),
    onManualRefresh,
    invalidationRevision: revision,
    active: true,
  });
  const panel = elements(root).find(node => node.type === InactiveAccountPanel);
  const content = panel ? InactiveAccountPanel(panel.props as React.ComponentProps<typeof InactiveAccountPanel>) : null;
  const controls = elements(root).flatMap(node => elements(node.props.refreshControl));
  return {
    root,
    fundAccount,
    state: mockSlots[0].value,
    buttons: elements(content).filter(node => node.type === Button),
    text: JSON.stringify(content),
    notice: (elements(root).find(node => node.type === NativeAssetRow)?.props as
      React.ComponentProps<typeof NativeAssetRow> | undefined)?.balanceStatus ??
      (JSON.stringify(content).includes('balance.cache.inactive') ? 'inactive' : undefined),
    sendEnabled: elements(root).find(node => node.props.label === 'nav.send')?.props.enabled,
    refreshing: controls.find(node => node.type === RefreshControl)?.props.refreshing,
    onPullRefresh: controls.find(node => node.type === RefreshControl)?.props.onRefresh,
    refreshAction: elements(root).find(node => node.type === RefreshAction)?.props,
  };
}

it('keeps the real Home Friendbot button mounted through background revalidation, failure and retry', async () => {
  const current = setup();
  current.gateway.loadAccountBalances.mockResolvedValue({ status: 'inactive', address: 'GA' });
  homeFrame(current);
  current.effects();
  await settle();
  const ready = homeFrame(current);
  expect(ready.buttons.map(button => button.props.label)).toContain('home.friendbot.action');
  expect(ready.buttons[0].props.disabled).toBe(false);
  const response = deferred<StellarAccountBalanceResult>();
  current.gateway.loadAccountBalances.mockReturnValueOnce(response.promise);
  homeFrame(current, 1);
  current.effects();
  await settle();
  const checking = homeFrame(current, 1);
  expect(checking.buttons.map(button => button.props.label)).toEqual(ready.buttons.map(button => button.props.label));
  expect(checking.text).toEqual(ready.text);
  expect(mockSlots[0].value).toBe(ready.state);
  expect(checking.refreshing).toBe(false);
  expect(checking.notice).toBeUndefined();
  response.resolve({ status: 'inactive', address: 'GA' });
  await settle();
  expect(homeFrame(current, 1).text).toEqual(ready.text);
  expect(homeFrame(current, 1).state).toBe(ready.state);
  current.gateway.loadAccountBalances.mockRejectedValueOnce(new Error('offline'));
  homeFrame(current, 2);
  current.effects();
  await settle();
  const failed = homeFrame(current, 2);
  expect(failed.buttons.map(button => button.props.label)).toEqual(ready.buttons.map(button => button.props.label));
  expect(failed.buttons[0].props.disabled).toBe(true);
  expect(failed.notice).toBe('inactive');
  expect(failed.refreshAction?.label).toBe('balance.cache.retry');
  const retry = deferred<StellarAccountBalanceResult>();
  current.gateway.loadAccountBalances.mockReturnValueOnce(retry.promise);
  homeFrame(current, 3);
  current.effects();
  await settle();
  expect(homeFrame(current, 3).notice).toBeDefined();
  retry.resolve({ status: 'inactive', address: 'GA' });
  await settle();
  expect(homeFrame(current, 3).notice).toBeUndefined();
  expect(homeFrame(current, 3).text).toEqual(ready.text);
});

it('keeps the identical inactive display state across repeated checks while tracking freshness separately', async () => {
  const current = setup();
  current.gateway.loadAccountBalances.mockResolvedValue({ status: 'inactive', address: 'GA' });
  current.render();
  current.effects();
  await settle();
  const ready = current.render();
  expect(ready.hasFreshInactiveSnapshot()).toBe(true);
  for (let revision = 1; revision <= 3; revision++) {
    const pending = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(pending.promise);
    current.render(accountA, true, revision);
    current.effects();
    await settle();
    const checking = current.render(accountA, true, revision);
    expect(checking.state).toBe(ready.state);
    expect(checking.hasFreshInactiveSnapshot()).toBe(false);
    pending.resolve({ status: 'inactive', address: 'GA' });
    await settle();
    expect(current.render(accountA, true, revision).state).toBe(ready.state);
    expect(checking.hasFreshInactiveSnapshot()).toBe(true);
  }
  current.dispose();
  expect(ready.hasFreshInactiveSnapshot()).toBe(false);
});

it('preserves content during manual refresh and publishes activation instead of suppressing new data', async () => {
  const current = setup();
  current.gateway.loadAccountBalances.mockResolvedValueOnce({ status: 'inactive', address: 'GA' });
  current.render();
  current.effects();
  await settle();
  const ready = current.render();
  const pending = deferred<StellarAccountBalanceResult>();
  current.gateway.loadAccountBalances.mockReturnValueOnce(pending.promise);
  const refreshing = ready.refresh();
  expect(current.render().state).toBe(ready.state);
  expect(ready.hasFreshInactiveSnapshot()).toBe(false);
  pending.resolve(active());
  await refreshing;
  expect(current.render().state).toMatchObject({ stale: false, snapshot: { status: 'active' } });
  expect(ready.hasFreshInactiveSnapshot()).toBe(false);
});

it('does not let inactive verification cross account partitions or trust cache-only inactive data', async () => {
  const current = setup();
  current.cache.replaceSnapshot(balancePartition, {
    ...balanceSnapshot(),
    balance: { status: 'inactive', address: 'GA' },
  });
  const pending = deferred<StellarAccountBalanceResult>();
  current.gateway.loadAccountBalances.mockReturnValueOnce(pending.promise);
  current.render();
  current.effects();
  await settle();
  expect(current.render().state).toMatchObject({ stale: true, refreshing: true });
  expect(current.render().hasFreshInactiveSnapshot()).toBe(false);
  pending.resolve({ status: 'inactive', address: 'GA' });
  await settle();
  const ready = current.render();
  const accountB = { ...accountA, id: 'b', address: 'GB' };
  expect(current.render(accountB).hasFreshInactiveSnapshot()).toBe(false);
  current.effects();
  await settle();
  expect(ready.hasFreshInactiveSnapshot()).toBe(false);
});

it('revalidates before funding during a silent check and refuses funding when the account has activated', async () => {
  const current = setup();
  current.gateway.loadAccountBalances.mockResolvedValueOnce({ status: 'inactive', address: 'GA' });
  homeFrame(current);
  current.effects();
  await settle();
  const old = deferred<StellarAccountBalanceResult>();
  current.gateway.loadAccountBalances.mockReturnValueOnce(old.promise);
  homeFrame(current, 1);
  current.effects();
  await settle();
  const checking = homeFrame(current, 1);
  current.gateway.loadAccountBalances.mockResolvedValueOnce(active());
  await checking.buttons[0].props.onPress?.();
  expect(checking.fundAccount).not.toHaveBeenCalled();
  expect(homeFrame(current, 1).buttons).toHaveLength(0);
  old.resolve({ status: 'inactive', address: 'GA' });
  await settle();
  expect(homeFrame(current, 1).buttons).toHaveLength(0);
});

it('keeps Home Send enabled and preserves active data/time until balances actually change', async () => {
  const current = setup();
  homeFrame(current);
  current.effects();
  await settle();
  const ready = homeFrame(current);
  expect(ready.sendEnabled).toBe(true);
  expect(ready.notice).toBeUndefined();
  for (const revision of [1, 2]) {
    const pending = deferred<StellarAccountBalanceResult>();
    current.gateway.loadAccountBalances.mockReturnValueOnce(pending.promise);
    homeFrame(current, revision);
    current.effects();
    await settle();
    expect(homeFrame(current, revision).sendEnabled).toBe(true);
    expect(homeFrame(current, revision).state).toBe(ready.state);
    pending.resolve(active());
    await settle();
    expect(homeFrame(current, revision).state).toBe(ready.state);
  }
  current.gateway.loadAccountBalances.mockResolvedValueOnce({
    ...active(),
    status: 'active',
    address: 'GA',
    balances: [{ kind: 'native', balance: '3.0000000' }],
  });
  homeFrame(current, 3);
  current.effects();
  await settle();
  expect(homeFrame(current, 3).state).toMatchObject({ snapshot: { balances: [{ balance: '3.0000000' }] } });
  expect(homeFrame(current, 3).sendEnabled).toBe(true);
  current.gateway.loadAccountBalances.mockRejectedValueOnce(new Error('offline'));
  homeFrame(current, 4);
  current.effects();
  await settle();
  expect(homeFrame(current, 4).sendEnabled).toBe(false);
  expect(homeFrame(current, 4).notice).toBeDefined();
});

it('omits Home refresh copy and timestamps while retaining honest cache/failure messages', () => {
  const ready = {
    kind: 'ready' as const,
    snapshot: { status: 'inactive' as const, address: 'GA' },
    stale: false,
    refreshing: false,
    refreshFailed: false,
    lastSuccessfulUpdateAt: new Date(0),
  };
  const render = (state: typeof ready) =>
    BalanceFreshnessNotice({ state, onRefresh: jest.fn(), showRefreshStatus: false });
  expect(render(ready)).toBeNull();
  const cached = render({ ...ready, stale: true, refreshing: true });
  expect(cached).toBeNull();
  expect(JSON.stringify(cached)).not.toContain('balance.cache.refreshing');
  expect(JSON.stringify(cached)).not.toContain('balance.cache.updated');
  const failed = render({ ...ready, stale: true, refreshFailed: true });
  expect(JSON.stringify(failed)).toContain('balance.cache.failed');
  expect(JSON.stringify(failed)).toContain('"accessibilityLiveRegion":"polite"');
  expect(elements(failed).some(node => node.type === NativeButton)).toBe(false);
  const retry = jest.fn();
  const detail = BalanceFreshnessNotice({ state: { ...ready, stale: true, refreshFailed: true }, onRefresh: retry });
  expect(elements(detail).some(node => node.type === NativeButton)).toBe(false);
  expect(retry).not.toHaveBeenCalled();
});

it('keeps a no-cache error visible during automatic retry instead of flashing a loader', async () => {
  const current = setup();
  current.gateway.loadAccountBalances.mockRejectedValueOnce(new Error('offline'));
  current.render();
  current.effects();
  await settle();
  const failed = current.render().state;
  const pending = deferred<StellarAccountBalanceResult>();
  current.gateway.loadAccountBalances.mockReturnValueOnce(pending.promise);
  current.render(accountA, true, 1);
  current.effects();
  await settle();
  expect(current.render(accountA, true, 1).state).toBe(failed);
  pending.resolve(active());
  await settle();
  expect(current.render(accountA, true, 1).state).toMatchObject({ kind: 'ready', stale: false });
});

function nativeSetup() {
  const current = setup();
  const response = (total = '10.0000000', subentryCount = 0): StellarAccountStateResult => ({
    status: 'active',
    account: {
      address: accountA.address,
      subentryCount,
      numSponsoring: 0,
      numSponsored: 0,
      flags: { authRequired: false, authClawbackEnabled: false },
      balances: [{ kind: 'native', balance: total, sellingLiabilities: '0' }],
    },
  });
  const reader = {
    networkId: accountA.networkId,
    loadAccountState: jest.fn(async () => response()),
    loadLedgerParameters: jest.fn(async () => ({ baseReserveStroops: 5000000, baseFeeStroops: 100 })),
  };
  const deps: BalanceProductDependencies = { ...current.deps, nativeReader: reader };
  const useRender = (
    revision = 0,
    snapshot = 0,
    account = accountA,
    activeScreen = true,
    nativeReader: NativeBalanceReader = reader,
  ) => {
    mockCursor = 0;
    return useNativeBalanceBreakdown(
      account,
      nativeReader === reader ? deps : { ...deps, nativeReader },
      activeScreen,
      revision,
      snapshot,
    );
  };
  return { ...current, render: useRender, reader, response };
}

it('silently retains XLM details through revision, snapshot and focus refreshes and publishes new reserve data', async () => {
  const current = nativeSetup();
  current.render();
  current.effects();
  await settle();
  const accepted = current.render();
  expect(accepted).toMatchObject({ available: '9.0000000', reserved: '1.0000000' });
  const next = deferred<StellarAccountStateResult>();
  current.reader.loadAccountState.mockReturnValueOnce(next.promise);
  expect(current.render(1, 1)).toBe(accepted);
  current.effects();
  expect(current.render(1, 1)).toBe(accepted);
  next.resolve(current.response('10.0000000', 2));
  await settle();
  const updated = current.render(1, 1);
  expect(updated).toMatchObject({ available: '8.0000000', reserved: '2.0000000' });
  expect(matchingNativeBalance(updated, '11.0000000', false)).toBeUndefined();
  expect(matchingNativeBalance(updated, '10.0000000', true)).toBeUndefined();
  expect(current.render(1, 1, accountA, false)).toBeUndefined();
  current.effects();
  expect(current.render(1, 1)).toBe(updated);
  current.effects();
});

it('retains a matching verified Home XLM balance under a detail sheet without retaining it for another account', async () => {
  const current = nativeSetup();
  current.render();
  current.effects();
  await settle();
  const accepted = current.render();
  mockCursor = 0;
  expect(
    useNativeBalanceBreakdown(accountA, { ...current.deps, nativeReader: current.reader }, false, 0, 0, true),
  ).toBe(accepted);
  mockCursor = 0;
  expect(
    useNativeBalanceBreakdown(
      { ...accountA, id: 'other', address: 'GB' },
      { ...current.deps, nativeReader: current.reader },
      false,
      0,
      0,
      true,
    ),
  ).toBeUndefined();
  mockCursor = 0;
  expect(
    useNativeBalanceBreakdown(
      { ...accountA, id: 'same-address-other-account' },
      { ...current.deps, nativeReader: current.reader },
      false,
      0,
      0,
      true,
    ),
  ).toBeUndefined();
  expect(matchingNativeBalance(accepted, '10.0000000', false)).toBe(accepted);
  expect(matchingNativeBalance(accepted, '10.0000000', true)).toBeUndefined();
});

it('clears XLM detail after a real refresh failure, and recovers on retry', async () => {
  const current = nativeSetup();
  current.render();
  current.effects();
  await settle();
  const accepted = current.render();
  current.reader.loadAccountState.mockRejectedValueOnce(new Error('offline'));
  expect(current.render(1)).toBe(accepted);
  current.effects();
  await settle();
  expect(current.render(1)).toBeUndefined();
  current.render(2);
  current.effects();
  await settle();
  expect(current.render(2)).toEqual(accepted);
});

it('isolates XLM details across account, network and reader changes and ignores obsolete completions', async () => {
  const current = nativeSetup();
  current.render();
  current.effects();
  await settle();
  const accepted = current.render();
  const obsolete = deferred<StellarAccountStateResult>();
  current.reader.loadAccountState.mockReturnValueOnce(obsolete.promise);
  current.render(1);
  current.effects();
  const otherAccount = { ...accountA, id: 'b', address: 'GB' };
  expect(current.render(1, 0, otherAccount)).toBeUndefined();
  current.effects();
  obsolete.resolve(current.response());
  await settle();
  expect(current.render(1, 0, otherAccount)).toBeUndefined();
  expect(current.render(1, 0, { ...accountA, networkId: 'stellar-mainnet' })).toBeUndefined();
  current.effects();
  expect(current.render(2, 0, accountA, true, { ...current.reader })).toBeUndefined();
  current.effects();
  await settle();
  expect(current.render(2, 0, accountA, true, current.reader)).not.toBe(accepted);
});

it('keeps Home cached failure in the existing XLM subtitle and clears it after success', async () => {
  const current = setup();
  homeFrame(current);
  current.effects();
  await settle();
  current.gateway.loadAccountBalances.mockRejectedValueOnce(new Error('offline'));
  homeFrame(current, 1);
  current.effects();
  await settle();
  const failed = homeFrame(current, 1);
  expect(failed.notice).toBe('failed');
  expect(failed.refreshAction?.label).toBe('balance.cache.retry');
  for (const scroll of elements(failed.root).filter(node => node.type === ScrollView)) {
    expect(elements(scroll.props.children).some(node => node.type === BalanceFreshnessNotice)).toBe(false);
  }
  homeFrame(current, 2);
  current.effects();
  await settle();
  expect(homeFrame(current, 2).notice).toBeUndefined();
});

it.each(['button', 'pull'] as const)('only shows the feedback at the deliberate Home %s refresh', async source => {
  const current = setup();
  current.gateway.loadAccountBalances.mockResolvedValue({ status: 'inactive', address: 'GA' });
  homeFrame(current);
  current.effects();
  await settle();
  const ready = homeFrame(current);
  const response = deferred<StellarAccountBalanceResult>();
  current.gateway.loadAccountBalances.mockReturnValueOnce(response.promise);
  if (source === 'button') ready.refreshAction?.onPress?.();
  else ready.onPullRefresh?.();
  await settle();
  const pending = homeFrame(current);
  expect(pending.refreshAction?.busy).toBe(source === 'button');
  expect(pending.refreshing).toBe(source === 'pull');
  response.resolve({ status: 'inactive', address: 'GA' });
  await settle();
  const done = homeFrame(current);
  expect(done.refreshAction?.busy).toBe(false);
  expect(done.refreshing).toBe(false);
});

it('keeps cached balances while the node checks or the old read is superseded, then retries when healthy', async () => {
  const current = setup();
  homeFrame(current);
  current.effects();
  await settle();

  current.gateway.loadAccountBalances.mockRejectedValueOnce(new NodeReadError('checking'));
  homeFrame(current, 1);
  current.effects();
  await settle();
  const checking = homeFrame(current, 1);
  expect(checking.state).toMatchObject({ kind: 'ready', stale: true, refreshing: true, refreshFailed: false });
  expect(checking.notice).toBe('stale');
  current.gateway.loadAccountBalances.mockRejectedValueOnce(new NodeReadError('superseded'));
  homeFrame(current, 2);
  current.effects();
  await settle();
  expect(homeFrame(current, 2).notice).toBe('stale');
  homeFrame(current, 3);
  current.effects();
  await settle();
  expect(homeFrame(current, 3).notice).toBeUndefined();
});

it('waits through cold node verification without hiding a subsequent offline error or blocking a retry', async () => {
  const current = setup();
  current.gateway.loadAccountBalances.mockRejectedValueOnce(new NodeReadError('checking'));
  current.render();
  current.effects();
  await settle();
  expect(current.render().state.kind).toBe('loading');
  current.gateway.loadAccountBalances.mockRejectedValueOnce(new Error('ledger-read-offline'));
  current.render(accountA, true, 1);
  current.effects();
  await settle();
  const failed = current.render(accountA, true, 1);
  expect(failed.state.kind).toBe('error');
  await failed.refresh();
  expect(current.render(accountA, true, 1).state).toMatchObject({ kind: 'ready', stale: false });
});

it('loads Home balances during a slow unrelated transaction status check', async () => {
  const current = setup();
  const status = deferred<void>();
  const recover = jest.fn(() => status.promise);
  homeFrame(current);
  current.effects();
  await settle();
  current.gateway.loadAccountBalances.mockClear();
  homeFrame(current, 0, recover).onPullRefresh?.();
  await settle();
  expect(recover).toHaveBeenCalledTimes(1);
  expect(current.gateway.loadAccountBalances).toHaveBeenCalledTimes(1);
  expect(homeFrame(current, 0, recover).refreshing).toBe(false);
  status.resolve(undefined);
});
