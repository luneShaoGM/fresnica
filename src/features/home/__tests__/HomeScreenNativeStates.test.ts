import { NetworkStatus } from '../components/NetworkStatus';
import { InMemoryBalanceCacheRepository } from '../../../platform/persistence/memory/InMemoryBalanceCacheRepository';
import React, { useEffect, useRef, useState } from 'react';
import { StateView } from '@fresnica/ui-native';

import { NativeButton } from '@ui/components/NativeButton';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { NativeStateView } from '@ui/components/NativeStateView';

import type { AccountRecord } from '../../../capabilities/account/types';
import { loadBalanceSnapshot } from '../../../capabilities/balance/loadBalanceSnapshot';
import type { BalanceProductDependencies } from '../../../capabilities/balance/BalanceCacheHydration';
import type { FriendbotDependencies } from '../../../capabilities/network/fundTestnetAccountWithFriendbot';
import { HomeScreen } from '../HomeScreen';
import { AssetList, PinnedNativeAssetRow } from '../components/AssetList';
import { BalanceFreshnessNotice } from '../components/BalanceFreshnessNotice';
import { Pressable, ScrollView, View } from 'react-native';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { InactiveAccountPanel } from '../components/InactiveAccountPanel';
import { AccountSummary } from '../components/AccountSummary';
import { AccountPickerSheet } from '@features/accounts/AccountPickerSheet';
import { RefreshAction } from '@ui/components/RefreshAction';
let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 320, height: 568, scale: 2, fontScale: mockFontScale }),
}));
let mockHomeQuote: { currency: 'USD'; rate: string; updatedAt: number; source: 'CoinGecko' } | undefined;
jest.mock('@features/valuation/useXlmQuote', () => ({ useXlmQuote: () => mockHomeQuote }));
import type { HomeBalanceState } from '../homeViewModel';

jest.mock('@fresnica/ui-native', () => ({
  StateView: () => null,
  Button: () => null,
}));

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useCallback: (callback: unknown) => callback,
    useEffect: jest.fn(),
    useMemo: (factory: () => unknown) => factory(),
    useRef: jest.fn(),
    useState: jest.fn(),
  };
});

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => ({
  useLocalization: () => ({ t: (key: string) => key }),
}));

jest.mock('../../../capabilities/balance/loadBalanceSnapshot', () => ({
  loadBalanceSnapshot: jest.fn(),
}));

jest.mock('../../../capabilities/network/fundTestnetAccountWithFriendbot', () => ({
  fundTestnetAccountWithFriendbot: jest.fn(),
  isFriendbotFundingAvailable: () => false,
}));

type NodeProps = Readonly<{
  children?: React.ReactNode;
  title?: string;
  description?: string;
  action?: React.ReactNode;
  line?: unknown;
  fiatEstimate?: React.ReactNode;
  reserveFiat?: string;
  tone?: string;
  label?: string;
  variant?: string;
  size?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  isReadOnly?: boolean;
  accountKindLabel?: string;
  hiddenLiquidityPoolShareCount?: number;
  refreshControl?: React.ReactElement<{ onRefresh: () => void }>;
}>;

function findElement(
  node: React.ReactNode,
  predicate: (element: React.ReactElement<NodeProps>) => boolean,
): React.ReactElement<NodeProps> | undefined {
  if (!React.isValidElement<NodeProps>(node)) return undefined;
  if (predicate(node)) return node;
  let result: React.ReactElement<NodeProps> | undefined;
  React.Children.forEach(node.props.children, child => {
    if (result === undefined) result = findElement(child, predicate);
  });
  return result;
}

const now = new Date('2026-10-19T00:00:00Z');
const account: AccountRecord = {
  id: 'account-a',
  address: 'GACCOUNT-A',
  identityKind: 'classic',
  networkId: 'stellar-testnet',
  label: 'Account A',
  sortOrder: 0,
  hidden: false,
  createdAt: now,
  updatedAt: now,
};

const balanceDependencies: BalanceProductDependencies = {
  networkId: 'stellar-testnet',
  now: () => new Date(0),
  cache: new InMemoryBalanceCacheRepository(),
  gateway: { loadAccountBalances: jest.fn() },
};
const friendbotDependencies = {} as FriendbotDependencies;
const mockedUseState = useState as unknown as jest.Mock;
const mockedUseEffect = useEffect as unknown as jest.Mock;
const mockedUseRef = useRef as unknown as jest.Mock;
const mockedLoadBalanceSnapshot = loadBalanceSnapshot as jest.MockedFunction<typeof loadBalanceSnapshot>;

function renderHome(
  state: HomeBalanceState,
  currentAccount: AccountRecord = account,
  categoryOptions: Pick<
    React.ComponentProps<typeof HomeScreen>,
    | 'assetCategory'
    | 'claimableContent'
    | 'poolsContent'
    | 'onClaimablePullRefresh'
    | 'onOpenAssetCategory'
    | 'discreet'
  > = {},
  refs: { current: unknown }[] = [],
) {
  let refIndex = 0;
  mockedUseRef.mockImplementation((initial: unknown) => (refs[refIndex++] ??= { current: initial }));
  const setBalanceState = jest.fn();
  const onSelectAccount = jest.fn();
  const onAddAccount = jest.fn();
  const setAccountPickerVisible = jest.fn();
  const onManualRefresh = jest.fn(async () => undefined);
  const onSend = jest.fn();
  const onOpenAsset = jest.fn();
  const onSwitchNetwork = jest.fn();
  let stateIndex = 0;
  mockedUseState.mockImplementation(() => {
    const index = stateIndex;
    stateIndex += 1;
    if (index === 0) return [state, setBalanceState];
    if (index === 1) return [false, setAccountPickerVisible];
    if (index === 2) return [false, jest.fn()];
    return [{}, jest.fn()];
  });

  const root = HomeScreen({
    account: currentAccount,
    selectableAccounts: [currentAccount],
    isWatchOnlyAccount: () => false,
    balanceDependencies,
    friendbotDependencies,
    canSign: currentAccount.identityKind === 'classic',
    onSelectAccount,
    onAddAccount,
    onSend,
    onSwitchNetwork,
    onManageAssets: jest.fn(),
    onOpenAsset,
    onManualRefresh,
    invalidationRevision: 0,
    active: true,
    ...categoryOptions,
  });
  return {
    root,
    setBalanceState,
    setAccountPickerVisible,
    onSelectAccount,
    onAddAccount,
    onManualRefresh,
    onSend,
    onOpenAsset,
    onSwitchNetwork,
  };
}

describe('Home native balance-state presentation', () => {
  it.each([
    { accountKindLabel: 'Classic account', isReadOnly: false },
    { accountKindLabel: 'Read-only classic account', isReadOnly: true },
    { accountKindLabel: 'Contract account', isReadOnly: true },
  ])('announces $accountKindLabel on the account switch button', status => {
    const onOpenAccountPicker = jest.fn();
    const root = AccountSummary({
      label: 'Account A',
      maskedAddress: 'GACC...NT-A',
      pickerVisible: false,
      onOpenAccountPicker,
      ...status,
    });
    const button = findElement(root, node => node.type === Pressable);
    expect(button?.props).toMatchObject({
      accessibilityRole: 'button',
      accessibilityLabel: `Current account Account A, ${status.accountKindLabel}`,
    });
    button?.props.onPress?.();
    expect(onOpenAccountPicker).toHaveBeenCalledTimes(1);
  });

  it('opens the account sheet from the summary and exposes Add account through the sheet', () => {
    const { root, onAddAccount, onSelectAccount, setAccountPickerVisible } = renderHome({ kind: 'loading' });
    const summary = findElement(root, node => node.type === AccountSummary);
    const sheet = findElement(root, node => node.type === AccountPickerSheet);
    expect(summary?.props).not.toHaveProperty('onAddAccount');
    expect(summary?.props).not.toHaveProperty('accountCount');
    expect(sheet?.props).toMatchObject({ onAddAccount, onSelectAccount, accounts: [account], visible: false });
    const props = summary?.props as React.ComponentProps<typeof AccountSummary>;
    props.onOpenAccountPicker();
    expect(setAccountPickerVisible).toHaveBeenCalledWith(true);
  });

  it('does not pass public address copy or fallback strings to Home display in discreet mode', () => {
    const { root } = renderHome({
      kind: 'ready',
      stale: false,
      refreshing: false,
      refreshFailed: false,
      snapshot: { status: 'inactive', address: account.address },
    }, { ...account, label: account.address }, { discreet: true });
    const summary = findElement(root, node => node.type === AccountSummary);
    expect(summary?.props).toMatchObject({ label: 'home.privacy.accountHidden', maskedAddress: undefined });
    const panel = findElement(root, node => node.type === InactiveAccountPanel);
    expect(panel?.props).toMatchObject({ address: undefined });
    expect(findElement(root, node => node.type === AccountPickerSheet)?.props).toMatchObject({ hideAddresses: true });
  });

  it('keeps read-only status inside the account card and leaves bottom safe-area inset to the tab bar', () => {
    const { root } = renderHome({ kind: 'loading' }, { ...account, identityKind: 'contract' });
    expect(root.props.safeAreaEdges).toEqual(['top', 'right', 'left']);
    const summary = findElement(root, node => node.type === AccountSummary);
    expect(summary?.props).toMatchObject({ isReadOnly: true, accountKindLabel: 'Contract account' });
    expect(findElement(root, node => node.type === PinnedNativeAssetRow)).toBeUndefined();
  });

  it('connects the Home network button to the chooser callback', () => {
    const { root, onSwitchNetwork } = renderHome({ kind: 'loading' });
    findElement(root, node => node.type === NetworkStatus)?.props.onPress?.();
    expect(onSwitchNetwork).toHaveBeenCalledTimes(1);
  });
  beforeEach(() => {
    mockHomeQuote = undefined;
    mockFontScale = 1;
    jest.clearAllMocks();
    mockedUseState.mockReset();
    mockedUseEffect.mockReset();
  });

  it('only shows the shared list placeholder without balance data', () => {
    const { root } = renderHome({ kind: 'loading' });
    expect(findElement(root, node => node.type === ListLoadingPlaceholder)?.props.title).toBe('home.loadingAssets');
  });

  it('moves the accessible refresh out of the brand bar, keeping the same pull path', async () => {
    const { root, onManualRefresh } = renderHome({ kind: 'error', message: 'offline' });
    const brandBar = findElement(root, node =>
      React.Children.toArray(node.props.children).some(child => React.isValidElement(child) && child.type === NetworkStatus),
    );
    expect(brandBar).toBeDefined();
    expect(findElement(brandBar, node => node.type === RefreshAction)).toBeUndefined();
    const action = findElement(root, node => node.type === RefreshAction);
    expect(action?.props).toMatchObject({ label: 'preferences.refresh', subtle: true, disabled: false });
    const pull = findElement(root, node => node.type === ScrollView && !!node.props.refreshControl);
    action?.props.onPress?.();
    pull?.props.refreshControl?.props.onRefresh();
    for (let index = 0; index < 10; index++) await Promise.resolve();
    expect(onManualRefresh).toHaveBeenCalledTimes(1);
  });

  it('does not render unsupported aggregate refresh controls for Home contract assets', () => {
    const { root } = renderHome({ kind: 'loading' }, account, { assetCategory: 'contracts' });
    expect(findElement(root, node => node.type === RefreshAction)).toBeUndefined();
    expect(findElement(root, node => node.type === ScrollView && !!node.props.refreshControl)).toBeUndefined();
  });

  it('shows a localized failure and refreshes the same account and dependencies', async () => {
    mockedLoadBalanceSnapshot.mockResolvedValue({
      status: 'active',
      address: account.address,
      balances: [],
      hiddenLiquidityPoolShareCount: 0,
    });
    const { root, setBalanceState, onSelectAccount, onManualRefresh, onSend } = renderHome({
      kind: 'error',
      message: 'Timeout reading Horizon for account A',
    });
    const state = findElement(root, element => element.type === NativeStateView);
    expect(state?.props).toMatchObject({
      title: 'home.balancesUnavailable',
      tone: 'error',
      description: 'home.balancesLoadError',
    });

    expect(state?.props.action).toBeUndefined();
    const refresh = findElement(root, element => element.type === RefreshAction);
    expect(refresh?.props.label).toBe('preferences.refresh');
    refresh?.props.onPress?.();
    for (let index = 0; index < 10; index++) await Promise.resolve();

    expect(setBalanceState.mock.calls[0][0]({ kind: 'error', message: 'Previous error' })).toEqual({
      kind: 'error',
      message: 'Previous error',
    });
    expect(mockedLoadBalanceSnapshot).toHaveBeenCalledWith(balanceDependencies, account);
    expect(onSelectAccount).not.toHaveBeenCalled();
    expect(onManualRefresh).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('explains unsupported contract balances without offering a classic-account retry', () => {
    const contractAccount: AccountRecord = { ...account, identityKind: 'contract', address: 'CCONTRACT-A' };
    const { root } = renderHome(
      {
        kind: 'ready',
        stale: false,
        refreshing: false,
        refreshFailed: false,
        snapshot: { status: 'unsupported-account', address: contractAccount.address },
      },
      contractAccount,
    );
    const state = findElement(root, element => element.type === NativeStateView);

    expect(state?.props).toMatchObject({
      title: 'home.assetsUnavailable',
      description: 'home.contractAssetsUnavailableDescription',
    });
    expect(state?.props.action).toBeUndefined();
    expect(mockedLoadBalanceSnapshot).not.toHaveBeenCalled();
  });

  it('leaves loading, inactive account funding and active balance rows on their existing paths', () => {
    const loading = renderHome({ kind: 'loading' }).root;
    const inactive = renderHome({
      kind: 'ready',
      stale: false,
      refreshing: false,
      refreshFailed: false,
      snapshot: { status: 'inactive', address: account.address },
    }).root;
    const active = renderHome({
      kind: 'ready',
      stale: false,
      refreshing: false,
      refreshFailed: false,
      snapshot: {
        status: 'active',
        address: account.address,
        balances: [],
        hiddenLiquidityPoolShareCount: 0,
      },
    }).root;

    expect(findElement(loading, element => element.type === NativeStateView)).toBeUndefined();
    expect(findElement(inactive, element => element.type === InactiveAccountPanel)).toBeDefined();
    expect(findElement(active, element => element.type === AssetList)).toBeDefined();
    expect(findElement(inactive, element => element.type === NativeStateView)).toBeUndefined();
    expect(findElement(active, element => element.type === NativeStateView)).toBeUndefined();
  });

  it.each([true, false])('forwards inactive snapshot freshness to the panel (stale=%s)', stale => {
    const { root } = renderHome({
      kind: 'ready',
      stale,
      refreshing: stale,
      refreshFailed: false,
      snapshot: { status: 'inactive', address: account.address },
    });
    const panel = findElement(root, element => element.type === InactiveAccountPanel);
    expect(panel?.props).toMatchObject({ stale, address: account.address });
  });

  it.each([1, 1.5])('keeps native XLM pinned outside both scrollers at font scale %s', fontScale => {
    mockFontScale = fontScale;
    const { root } = renderHome({
      kind: 'ready',
      stale: false,
      refreshing: false,
      refreshFailed: false,
      snapshot: {
        status: 'active',
        address: account.address,
        balances: [
          { asset: { kind: 'native', code: 'XLM' }, balance: '100.0000000' },
          { asset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' }, balance: '7' },
        ],
        hiddenLiquidityPoolShareCount: 0,
      },
    });
    const screenChildren = React.Children.toArray(root.props.children) as React.ReactElement<NodeProps>[];
    const layout = screenChildren[0];
    expect(layout.type).toBe(View);
    const regions = React.Children.toArray(layout.props.children) as React.ReactElement<NodeProps>[];
    expect(regions.map(region => region.type)).toEqual([ScrollView, View, ScrollView, BalanceFreshnessNotice]);
    expect(regions[3].props).toMatchObject({ showRefreshStatus: false });
    for (const region of regions.slice(0, 3)) {
      expect(findElement(region, element => element.type === BalanceFreshnessNotice)).toBeUndefined();
    }
    expect(findElement(regions[0], element => element.type === PinnedNativeAssetRow)).toBeUndefined();
    expect(findElement(regions[1], element => element.type === PinnedNativeAssetRow)?.props.line).toMatchObject({
      asset: { kind: 'native', code: 'XLM' },
    });
    expect(findElement(regions[2], element => element.type === AssetList)).toBeDefined();
    expect(findElement(regions[2], element => element.type === PinnedNativeAssetRow)).toBeUndefined();
  });

  it.each([1.6, 2])(
    'scrolls native and issued assets together at font scale %s without changing refresh',
    async fontScale => {
      mockFontScale = fontScale;
      const snapshot = {
        status: 'active' as const,
        address: account.address,
        balances: [
          { asset: { kind: 'native' as const, code: 'XLM' as const }, balance: '922337203685.4775807' },
          { asset: { kind: 'credit' as const, code: 'USD', issuer: 'GISSUER' }, balance: '7' },
        ],
        hiddenLiquidityPoolShareCount: 0,
      };
      const { root, onManualRefresh, onOpenAsset } = renderHome({
        kind: 'ready',
        stale: true,
        refreshing: false,
        refreshFailed: true,
        lastSuccessfulUpdateAt: now,
        snapshot,
      });
      const layout = React.Children.toArray(root.props.children)[0] as React.ReactElement<NodeProps>;
      const regions = React.Children.toArray(layout.props.children) as React.ReactElement<NodeProps>[];
      expect(regions.map(region => region.type)).toEqual([ScrollView, ScrollView]);
      expect(findElement(regions[0], element => element.type === PinnedNativeAssetRow)).toBeUndefined();
      const assets = React.Children.toArray(regions[1].props.children) as React.ReactElement<NodeProps>[];
      expect(assets.map(element => element.type)).toEqual([BalanceFreshnessNotice, PinnedNativeAssetRow, AssetList]);
      expect(assets[0].props).toMatchObject({ showRefreshStatus: false, state: { stale: true, refreshFailed: true } });
      const native = assets[1] as React.ReactElement<React.ComponentProps<typeof PinnedNativeAssetRow>>;
      expect(native.props.line).toBe(snapshot.balances[0]);
      expect(native.props.onOpenAsset).toBe(onOpenAsset);
      native.props.onOpenAsset(native.props.line.asset);
      expect(onOpenAsset).toHaveBeenCalledWith(snapshot.balances[0].asset);

      const loaded = new Promise<void>(resolve => {
        mockedLoadBalanceSnapshot.mockImplementationOnce(async () => {
          resolve();
          return snapshot;
        });
      });
      regions[1].props.refreshControl?.props.onRefresh();
      await loaded;
      expect(onManualRefresh).toHaveBeenCalledTimes(1);
      expect(mockedLoadBalanceSnapshot).toHaveBeenCalledTimes(1);
      expect(mockedLoadBalanceSnapshot).toHaveBeenCalledWith(balanceDependencies, account);
    },
  );

  it('embeds the mainnet XLM quote in the pinned reserve row instead of a separate fixed row', () => {
    const mainnetAccount = { ...account, networkId: 'stellar-mainnet' };
    mockHomeQuote = { currency: 'USD', rate: '0.50000000', updatedAt: Date.now(), source: 'CoinGecko' };
    const { root } = renderHome(
      {
        kind: 'ready',
        stale: false,
        refreshing: false,
        refreshFailed: false,
        snapshot: {
          status: 'active',
          address: account.address,
          balances: [{ asset: { kind: 'native', code: 'XLM' }, balance: '10.0000000' }],
          hiddenLiquidityPoolShareCount: 0,
        },
      },
      mainnetAccount,
    );
    const pinned = findElement(root, node => node.type === PinnedNativeAssetRow);
    expect(pinned?.props).toMatchObject({ currency: 'USD', availableFiat: '5.00' });
    expect(pinned?.props.reserveFiat).toBeUndefined();
  });

  it('combines pinned XLM, the brand header and in-place Claimable without swapping the scroll regions', () => {
    const state: HomeBalanceState = {
      kind: 'ready',
      stale: false,
      refreshing: false,
      refreshFailed: false,
      snapshot: {
        status: 'active',
        address: account.address,
        balances: [{ asset: { kind: 'native', code: 'XLM' }, balance: '10.0000000' }],
        hiddenLiquidityPoolShareCount: 2,
      },
    };
    const openCategory = jest.fn();
    const refreshClaimable = jest.fn();
    const content = React.createElement(View, { testID: 'embedded-claimable' });

    const tokens = renderHome(state, account, {
      assetCategory: 'tokens',
      onOpenAssetCategory: openCategory,
    }).root;
    const tokenLayout = React.Children.toArray(tokens.props.children)[0] as React.ReactElement<NodeProps>;
    const tokenRegions = React.Children.toArray(tokenLayout.props.children) as React.ReactElement<NodeProps>[];
    expect(tokenRegions.map(region => region.type)).toEqual([ScrollView, View, ScrollView, BalanceFreshnessNotice]);
    expect(tokenRegions[3].props).toMatchObject({ state, showRefreshStatus: false });
    for (const region of tokenRegions.slice(0, 3)) {
      expect(findElement(region, node => node.type === BalanceFreshnessNotice)).toBeUndefined();
    }
    expect(findElement(tokenRegions[0], node => node.type === AppBrandMark)).toBeDefined();
    expect(findElement(tokens, node => node.type === ListLoadingPlaceholder)).toBeUndefined();
    expect(findElement(tokenRegions[1], node => node.type === PinnedNativeAssetRow)).toBeDefined();
    expect(findElement(tokenRegions[2], node => node.type === AssetList)?.props.hiddenLiquidityPoolShareCount).toBe(2);
    findElement(
      tokenRegions[0],
      node => node.type === Pressable && node.props.accessibilityLabel === 'claimable.category.choose',
    )?.props.onPress?.();
    expect(openCategory).toHaveBeenCalledTimes(1);

    const claimable = renderHome(state, account, {
      assetCategory: 'claimable',
      claimableContent: content,
      onClaimablePullRefresh: refreshClaimable,
    }).root;
    const claimableLayout = React.Children.toArray(claimable.props.children)[0] as React.ReactElement<NodeProps>;
    const claimableRegions = React.Children.toArray(claimableLayout.props.children) as React.ReactElement<NodeProps>[];
    expect(claimableRegions.map(region => region.type)).toEqual([ScrollView, ScrollView]);
    expect(findElement(claimableLayout, node => node.type === BalanceFreshnessNotice)).toBeUndefined();
    expect(findElement(claimableRegions[0], node => node.type === AppBrandMark)).toBeDefined();
    expect(findElement(claimableRegions[1], node => node.type === AssetList)).toBeUndefined();
    expect(findElement(claimableRegions[1], node => node.type === PinnedNativeAssetRow)).toBeUndefined();
    expect(findElement(claimableRegions[1], node => node === content)).toBe(content);
    const refresh = claimableRegions[1].props.refreshControl as React.ReactElement<{ onRefresh: () => void }>;
    refresh.props.onRefresh();
    expect(refreshClaimable).toHaveBeenCalledTimes(1);
  });

  it.each(['claimable', 'pools'] as const)(
    'runs a %s manual refresh while the token refresh is still pending',
    async assetCategory => {
      const state: HomeBalanceState = {
        kind: 'ready',
        stale: false,
        refreshing: false,
        refreshFailed: false,
        snapshot: {
          status: 'active',
          address: account.address,
          balances: [{ asset: { kind: 'native', code: 'XLM' }, balance: '10.0000000' }],
          hiddenLiquidityPoolShareCount: 0,
        },
      };
      const refs: { current: unknown }[] = [];
      const requestEmbeddedRefresh = jest.fn();
      let finishTokenRequest!: (snapshot: Awaited<ReturnType<typeof loadBalanceSnapshot>>) => void;
      mockedLoadBalanceSnapshot.mockReturnValueOnce(new Promise(resolve => {
        finishTokenRequest = resolve;
      }));
      const tokens = renderHome(state, account, { assetCategory: 'tokens' }, refs);
      const tokenRefresh = findElement(tokens.root, node => node.type === RefreshAction)!;
      tokenRefresh.props.onPress?.();
      await Promise.resolve();

      const embedded = renderHome(
        state,
        account,
        {
          assetCategory,
          ...(assetCategory === 'claimable'
            ? { claimableContent: React.createElement(View) }
            : { poolsContent: React.createElement(View) }),
          onClaimablePullRefresh: requestEmbeddedRefresh,
        },
        refs,
      );
      const button = findElement(embedded.root, node => node.type === RefreshAction)!;
      expect(button.props).toMatchObject({ busy: false, disabled: false });
      button.props.onPress?.();
      tokenRefresh.props.onPress?.();
      finishTokenRequest(state.snapshot);

      expect(requestEmbeddedRefresh).toHaveBeenCalledTimes(1);
      expect(tokens.onManualRefresh).toHaveBeenCalledTimes(1);
    },
  );

  it('forwards optional description and action through the native state facade', () => {
    const action = React.createElement(NativeButton, { label: 'Retry', onPress: jest.fn() });
    const element = NativeStateView({
      title: 'Balance error',
      description: 'Offline',
      tone: 'error',
      action,
    });

    expect(element.type).toBe(StateView);
    expect(element.props).toMatchObject({
      title: 'Balance error',
      description: 'Offline',
      tone: 'error',
      action,
    });
  });
});
