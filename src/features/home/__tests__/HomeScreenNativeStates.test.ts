import { NetworkStatus } from '../components/NetworkStatus';
import { InMemoryBalanceCacheRepository } from '../../../platform/persistence/memory/InMemoryBalanceCacheRepository';
import { PrimaryTabHeader } from '@ui/components/Header';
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
import { AssetList, NativeAssetRow } from '../components/AssetList';
import { BalanceFreshnessNotice } from '../components/BalanceFreshnessNotice';
import { HomeAssetFiltersSheet } from '../components/HomeAssetFiltersSheet';
import { defaultHomeAssetFilters, type HomeAssetFilters } from '../homeAssetFilters';
import { WalletActionIcon } from '@ui/components/SmallIcons';
import { defaultTheme } from '@ui/theme';
import { BottomSheet } from '@ui/components/BottomSheet';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { InactiveAccountPanel } from '../components/InactiveAccountPanel';
import { AccountSummary } from '../components/AccountSummary';
import { AccountPickerSheet } from '@features/accounts/AccountPickerSheet';
import { RefreshAction } from '@ui/components/RefreshAction';
import { AppIcon } from '@ui/components/AppIcon';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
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
  mark?: React.ReactNode;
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
  hiddenLiquidityPoolShareCount?: number;
  refreshControl?: React.ReactElement<{ onRefresh: () => void }>;
  stickyHeaderIndices?: number[];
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
  categoryOptions: Partial<Pick<
    React.ComponentProps<typeof HomeScreen>,
    | 'assetCategory'
    | 'claimableContent'
    | 'poolsContent'
    | 'onClaimablePullRefresh'
    | 'onOpenAssetCategory'
    | 'discreet'
    | 'hideBalances'
    | 'onToggleBalances'
    | 'favoriteAssetKeys'
    | 'onManageAssets'
    | 'canSign'
    | 'onSwap'
    | 'onReceive'
    | 'pendingBackupAccount'
    | 'active'
  >> = {},
  refs: { current: unknown }[] = [],
  filterState: { filters: HomeAssetFilters; open: boolean } = { filters: defaultHomeAssetFilters, open: false },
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
    if (index === 1) return [undefined, jest.fn()]; // Balance request lifecycle state.
    if (index === 2) return [false, setAccountPickerVisible];
    if (index === 3) return [false, jest.fn()];
    if (index === 5) return [filterState.filters, (next: React.SetStateAction<HomeAssetFilters>) => {
      filterState.filters = typeof next === 'function' ? next(filterState.filters) : next;
    }];
    if (index === 6) return [filterState.open, (open: boolean) => { filterState.open = open; }];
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

describe('Home asset filters', () => {
  const native = { asset: { kind: 'native', code: 'XLM' }, balance: '1' } as const;
  const zero = { asset: { kind: 'credit', code: 'ZERO', issuer: 'GZERO' }, balance: '0.0000000' } as const;
  const usd = { asset: { kind: 'credit', code: 'USD', issuer: 'GUSD' }, balance: '2' } as const;
  const state: HomeBalanceState = {
    kind: 'ready', stale: false, refreshing: false, refreshFailed: false,
    snapshot: { status: 'active', address: account.address, balances: [native, zero, usd], hiddenLiquidityPoolShareCount: 0 },
  };
  function fixture(favoriteAssetKeys: readonly string[], discreet = false, assetCategory: 'tokens' | 'pools' = 'tokens', canSign = true, hideBalances?: boolean) {
    const filterState = { filters: defaultHomeAssetFilters, open: false };
    const onManageAssets = jest.fn();
    const refs: { current: unknown }[] = [];
    const draw = () => renderHome(state, account, {
      favoriteAssetKeys, discreet, assetCategory, onManageAssets, canSign, hideBalances,
    }, refs, filterState).root;
    const open = () => findElement(draw(), n => n.props.accessibilityLabel === 'home.assetOptions.title')?.props.onPress?.();
    const sheet = () => {
      const n = findElement(draw(), e => e.type === HomeAssetFiltersSheet);
      if (!n) throw Error('Missing asset filter sheet');
      return n.props as React.ComponentProps<typeof HomeAssetFiltersSheet>;
    };
    const option = (label: string) => {
      const entry = findElement(HomeAssetFiltersSheet(sheet()), n => n.props.label === label);
      if (!entry) throw Error('Missing asset option: ' + label);
      const render = entry.type as (props: NodeProps) => React.ReactElement<React.ComponentProps<typeof Pressable>>;
      const button = render(entry.props);
      expect(button.type).toBe(Pressable);
      return button.props;
    };
    const toggle = (key: 'starredOnly' | 'hideZero') => option('home.assetFilters.' + key);
    const add = () => option('trustlines.add.title');
    return { draw, open, sheet, toggle, add, filterState, onManageAssets };
  }
  const assetList = (root: React.ReactNode) => findElement(root, n => n.type === AssetList)?.props as
    React.ComponentProps<typeof AssetList> | undefined;
  it.each(['tokens', 'pools', 'claimable', 'contracts'] as const)(
    'keeps balance privacy in one Asset Options switch across Home categories (%s)', assetCategory => {
      let hidden = true;
      const filters = { ...defaultHomeAssetFilters, starredOnly: true, hideZero: true };
      const filterState = { filters, open: false };
      const refs: { current: unknown }[] = [];
      const onToggleBalances = jest.fn(() => { hidden = !hidden; });
      const draw = () => renderHome(state, account,
        { discreet: true, hideBalances: hidden, onToggleBalances, assetCategory }, refs, filterState).root;
      const sheet = () => {
        const rendered = findElement(draw(), n => n.type === HomeAssetFiltersSheet);
        return rendered!.props as React.ComponentProps<typeof HomeAssetFiltersSheet>;
      };
      const balanceSwitch = () => {
        const entry = findElement(HomeAssetFiltersSheet(sheet()), n => n.props.label === 'home.privacy.hideBalances')!;
        const render = entry.type as (props: NodeProps) => React.ReactElement<React.ComponentProps<typeof Pressable>>;
        return render(entry.props);
      };
      for (const label of ['home.privacy.hideBalances', 'home.privacy.showBalances']) {
        expect(findElement(draw(), n => n.props.accessibilityLabel === label)).toBeUndefined();
      }
      if (assetCategory === 'tokens') expect(assetList(draw())).toMatchObject({ hideBalances: true, discreet: true });
      const trigger = findElement(draw(), n => n.props.accessibilityLabel === 'home.assetOptions.title');
      trigger?.props.onPress?.();
      expect(sheet().visible).toBe(true);
      const first = balanceSwitch();
      expect(first.props).toMatchObject({
        accessibilityRole: 'switch',
        accessibilityLabel: 'home.privacy.hideBalances',
        accessibilityState: { checked: true, disabled: false },
      });
      expect(findElement(first, n => n.type === AppIcon)?.props).toMatchObject({ name: 'eyeOff' });
      expect(findElement(first, n => n.type === Text && n.props.children === 'home.assetFilters.on')).toBeDefined();
      first.props.onPress?.({} as never);
      expect(sheet()).toMatchObject({ visible: true, hideBalances: false });
      expect(sheet().filters).toEqual(assetCategory === 'tokens' ? filters : undefined);
      const second = balanceSwitch();
      expect(second.props.accessibilityState?.checked).toBe(false);
      expect(findElement(second, n => n.type === AppIcon)?.props).toMatchObject({ name: 'eye' });
      expect(findElement(second, n => n.type === Text && n.props.children === 'home.assetFilters.off')).toBeDefined();
      if (assetCategory === 'tokens') expect(assetList(draw())).toMatchObject({ hideBalances: false, discreet: true });
      expect(findElement(draw(), n => n.type === AccountSummary)?.props).toMatchObject({ maskedAddress: undefined });
      second.props.onPress?.({} as never);
      expect(sheet()).toMatchObject({ visible: true, hideBalances: true });
      expect(filterState.filters).toEqual(filters);
      sheet().onClose();
      expect(sheet().visible).toBe(false);
      first.props.onPress?.({} as never);
      trigger?.props.onPress?.();
      first.props.onPress?.({} as never);
      expect(onToggleBalances).toHaveBeenCalledTimes(2);
    },
  );
  it('filters issued assets through the single menu and never hides XLM', () => {
    const h = fixture(['USD:GUSD']);
    expect(findElement(h.draw(), n => n.type === NativeAssetRow)).toBeDefined();
    expect(findElement(h.draw(), n => n.props.accessibilityLabel === 'home.assetFilters.starredOnly')).toBeUndefined();
    h.open();
    expect(h.sheet().visible).toBe(true);
    expect(h.toggle('hideZero').accessibilityState?.checked).toBe(false);
    h.toggle('hideZero').onPress?.({} as never);
    expect(h.toggle('hideZero').accessibilityState?.checked).toBe(true);
    expect(assetList(h.draw())?.balances).toEqual([native, usd]);
    h.toggle('starredOnly').onPress?.({} as never);
    h.sheet().onClose();
    expect(h.sheet().visible).toBe(false);
    expect(h.filterState.filters).toEqual({ starredOnly: true, hideZero: true });
    expect(assetList(h.draw())?.balances).toEqual([native, usd]);
    expect(findElement(h.draw(), n => n.type === NativeAssetRow)).toBeDefined();
    h.open();
    h.toggle('starredOnly').onPress?.({} as never);
    expect(assetList(h.draw())?.balances).toEqual([native, usd]);
  });
  it('offers to clear an empty result without changing the assets', () => {
    const h = fixture([]);
    h.open();
    h.toggle('starredOnly').onPress?.({} as never);
    h.sheet().onClose();
    const group = findElement(h.draw(), n => n.type === AssetList) as
      React.ReactElement<React.ComponentProps<typeof AssetList>> | undefined;
    const empty = group?.props.emptyState as React.ReactElement<React.ComponentProps<typeof NativeStateView>> | undefined;
    expect(empty?.type).toBe(NativeStateView);
    expect(findElement(h.draw(), n => n.type === NativeAssetRow)).toBeDefined();
    const clear = empty?.props.action as React.ReactElement<{ onPress: () => void }>;
    clear.props.onPress();
    expect(assetList(h.draw())?.balances).toEqual([native, zero, usd]);
  });
  it('hides the menu on other categories and does not filter by balance while discreet', () => {
    const pools = fixture([], false, 'pools');
    expect(findElement(pools.draw(), n => n.props.accessibilityLabel === 'home.assetOptions.title')).toBeUndefined();
    const h = fixture([], true);
    h.filterState.filters = { ...defaultHomeAssetFilters, hideZero: true };
    expect(assetList(h.draw())?.balances).toEqual([native, zero, usd]);
    h.open();
    expect(h.toggle('hideZero')).toMatchObject({ disabled: true, accessibilityState: { checked: false } });
    expect(h.toggle('hideZero').onPress).toBeUndefined();
  });
  it.each([false, true])('uses balance privacy, not address privacy, for zero filtering (%s)', (hideBalances) => {
    const h = fixture([], !hideBalances, 'tokens', true, hideBalances);
    h.filterState.filters = { ...defaultHomeAssetFilters, hideZero: true };
    h.open();
    expect(h.toggle('hideZero').accessibilityState).toMatchObject({ disabled: hideBalances, checked: !hideBalances });
    expect(assetList(h.draw())?.balances).toEqual(hideBalances ? [native, zero, usd] : [native, usd]);
  });
  it('shows three large buttons with distinct off, on, and primary styles and no sorting controls', () => {
    const h = fixture([]);
    h.open();
    const menu = HomeAssetFiltersSheet(h.sheet());
    const scroll = findElement(menu, n => n.type === ScrollView);
    const entries = React.Children.toArray(scroll?.props.children);
    expect(entries).toHaveLength(1); // The balance switch is omitted if no shared preference callback was supplied.
    expect(React.Children.count((entries[0] as React.ReactElement<NodeProps>).props.children)).toBe(3);
    const background = (props: React.ComponentProps<typeof Pressable>) =>
      StyleSheet.flatten(typeof props.style === 'function' ? props.style({ pressed: false }) : props.style);
    expect(background(h.toggle('starredOnly'))).toMatchObject({ minHeight: 52, backgroundColor: defaultTheme.colors.surface });
    expect(background(h.toggle('hideZero'))).toMatchObject({ minHeight: 52, backgroundColor: defaultTheme.colors.surface });
    h.toggle('hideZero').onPress?.({} as never);
    expect(background(h.toggle('hideZero'))).toMatchObject({ minHeight: 52, backgroundColor: defaultTheme.colors.actionPrimarySubtle });
    expect(background(h.add())).toMatchObject({ minHeight: 52, backgroundColor: defaultTheme.colors.actionPrimary });
  });
  it('opens the same Add Asset flow from the labeled plus left of the asset options', () => {
    const h = fixture([]);
    const root = h.draw();
    const row = findElement(root, node =>
      React.Children.toArray(node.props.children).some(child =>
        React.isValidElement<NodeProps>(child) && child.props.accessibilityLabel === 'trustlines.add.title',
      ),
    );
    const controls = React.Children.toArray(row?.props.children).filter(React.isValidElement<NodeProps>);
    expect(controls.slice(0, 2).map(control => control.props.accessibilityLabel)).toEqual([
      'trustlines.add.title', 'home.assetOptions.title',
    ]);
    expect(findElement(controls[0], node => node.type === AppIcon)?.props)
      .toMatchObject({ name: 'plus', size: 18 });
    expect(findElement(controls[0], node => node.type === Text && node.props.children === 'home.assets.add'))
      .toBeDefined();
    const add = controls[0] as React.ReactElement<React.ComponentProps<typeof Pressable>>;
    const style = typeof add.props.style === 'function' ? add.props.style({ pressed: false }) : add.props.style;
    expect(StyleSheet.flatten(style)).toMatchObject({ minWidth: 44, minHeight: 44, flexDirection: 'row' });
    controls[0]!.props.onPress?.();
    expect(h.onManageAssets).toHaveBeenCalledTimes(1);
    expect(h.sheet().visible).toBe(false);
  });

  it('does not offer the shortcut for stale balances or outside the Tokens section', () => {
    const pools = fixture([], false, 'pools');
    const stale = renderHome({ ...state, stale: true }, account).root;
    for (const root of [pools.draw(), stale]) {
      expect(findElement(root, n => n.props.accessibilityLabel === 'trustlines.add.title')).toBeUndefined();
    }
  });

  it.each(['android', 'ios'] as const)('opens Add Asset once from the shared menu (%s)', platform => {
    const restore = jest.replaceProperty(Platform, 'OS', platform);
    try {
      const h = fixture([]);
      expect(findElement(h.draw(), n => n.props.accessibilityLabel === 'trustlines.add.title')).toBeDefined();
      h.open();
      const add = h.add();
      expect(add.disabled).toBe(false);
      add.onPress?.({} as never);
      add.onPress?.({} as never);
      expect(h.sheet().visible).toBe(false);
      expect(h.onManageAssets).toHaveBeenCalledTimes(platform === 'ios' ? 0 : 1);
      const nextSheet = h.sheet();
      const nativeSheet = HomeAssetFiltersSheet(nextSheet);
      expect(nativeSheet.type).toBe(BottomSheet);
      expect(nativeSheet.props.onDismiss).toBe(nextSheet.onDismiss);
      nativeSheet.props.onDismiss?.();
      nativeSheet.props.onDismiss?.();
      expect(h.onManageAssets).toHaveBeenCalledTimes(1);
    } finally {
      restore.restore();
    }
  });
  it('keeps read-only account filters working without allowing Add Asset', () => {
    const h = fixture(['USD:GUSD'], false, 'tokens', false);
    expect(findElement(h.draw(), n => n.props.accessibilityLabel === 'trustlines.add.title')).toBeUndefined();
    h.open();
    expect(h.sheet().visible).toBe(true);
    expect(h.add().disabled).toBe(true);
    expect(h.add().onPress).toBeUndefined();
    h.sheet().onDismiss();
    expect(h.onManageAssets).not.toHaveBeenCalled();
    h.toggle('starredOnly').onPress?.({} as never);
    expect(assetList(h.draw())?.balances).toEqual([native, usd]);
  });
});

describe('Home native balance-state presentation', () => {
  it.each([
    { isReadOnly: false, label: 'Account A' },
    { isReadOnly: true, label: 'Account A, accounts.access.readOnly' },
  ])('announces the account access state (read-only: $isReadOnly)', status => {
    const onOpenAccountPicker = jest.fn();
    const root = AccountSummary({
      label: 'Account A',
      maskedAddress: 'GACC...NT-A',
      pickerVisible: false,
      onOpenAccountPicker,
      isReadOnly: status.isReadOnly,
    });
    const button = findElement(root, node => node.type === Pressable);
    expect(button?.props).toMatchObject({
      accessibilityRole: 'button',
      accessibilityLabel: status.label,
    });
    expect(Boolean(findElement(root, node => node.props.children === 'accounts.access.readOnly'))).toBe(status.isReadOnly);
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

  it('passes the pending account only to the account sheet’s display path', () => {
    const pending = { ...account, id: 'pending-backup', address: 'GPENDING', label: 'Backup pending' };
    const { root } = renderHome({ kind: 'loading' }, account, { pendingBackupAccount: pending });
    const summary = findElement(root, node => node.type === AccountSummary);
    expect(summary?.props).toMatchObject({ address: account.address });
    const sheet = findElement(root, node => node.type === AccountPickerSheet);
    expect(sheet?.props).toMatchObject({
      accounts: [account], pendingBackupAccount: pending, selectedAccountId: account.id,
    });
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
    expect(root.props.safeAreaTone).toBe('surface');
    const summary = findElement(root, node => node.type === AccountSummary);
    expect(summary?.props).toMatchObject({ isReadOnly: true });
    expect(findElement(root, node => node.type === NativeAssetRow)).toBeUndefined();
  });

  it('uses the measured Home brand, action tiles, and asset row sizes', () => {
    const { root } = renderHome({ kind: 'loading' });
    const header = findElement(root, node => node.type === PrimaryTabHeader);
    const brand = findElement(header?.props.mark, node => node.type === AppBrandMark);
    expect(brand?.props).toMatchObject({ variant: 'actions', size: 28 });
    const { createStyles } = require('../styles');
    const styles = createStyles(require('../../../ui/theme').defaultTheme);
    expect(findElement(root, node => node.type === PrimaryTabHeader)?.props.title).toBe('Fresnica');
    expect(styles.brandMark).toMatchObject({ width: 28, height: 28, borderRadius: 14, overflow: 'hidden' });
    expect(styles.networkText).toMatchObject({ fontSize: 13, lineHeight: 18 });
    expect(styles.action).toMatchObject({ minHeight: 64, borderRadius: 16, paddingHorizontal: 6 });
    expect(styles.actionText.fontSize).toBe(13);
    expect(styles.assetRow).toMatchObject({ minHeight: 64, gap: 12 });
    expect(styles.assetBadge).toMatchObject({ width: 40, height: 40 });
    expect(styles.assetBadge).not.toHaveProperty('borderRadius');
    expect(styles.assetBadge).not.toHaveProperty('overflow');
  });

  it('uses the same bold label weight and applies theme green only to the enabled Send and Receive tiles', () => {
    const ready: HomeBalanceState = {
      kind: 'ready', stale: false, refreshing: false, refreshFailed: false,
      snapshot: { status: 'active', address: account.address, balances: [], hiddenLiquidityPoolShareCount: 0 },
    };
    const { root } = renderHome(ready, account, { onSwap: jest.fn(), onReceive: jest.fn() });
    for (const [label, color] of [
      ['nav.send', defaultTheme.colors.actionPrimary],
      ['nav.swap', defaultTheme.colors.onActionPrimary],
      ['receive.title', defaultTheme.colors.actionPrimary],
    ] as const) {
      const entry = findElement(root, n => n.props.label === label);
      if (!entry) throw Error('Missing action: ' + label);
      const render = entry.type as (props: NodeProps) => React.JSX.Element;
      const button = render(entry.props);
      expect(findElement(button, n => n.type === WalletActionIcon)?.props).toMatchObject({ color });
      const title = findElement(button, n => n.type === Text) as React.ReactElement<React.ComponentProps<typeof Text>>;
      expect(StyleSheet.flatten(title.props.style)).toMatchObject({ color, fontWeight: '700' });
    }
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

  it('keeps accessible Refresh in the assets header, and de-duplicates button and pull', async () => {
    const { root, onManualRefresh } = renderHome({ kind: 'error', message: 'offline' });
    const brandBar = findElement(root, node =>
      React.Children.toArray(node.props.children).some(child => React.isValidElement(child) && child.type === NetworkStatus),
    );
    const refresh = findElement(root, node => node.type === RefreshAction);
    expect(refresh?.props.label).toBe('preferences.refresh');
    expect(findElement(brandBar, node => node.type === RefreshAction)).toBeUndefined();
    const pull = findElement(root, node => node.type === ScrollView && !!node.props.refreshControl)!;
    expect(findElement(pull, node => node.type === AccountSummary)).toBeUndefined();
    expect(findElement(pull, node => node.type === NetworkStatus)).toBeUndefined();
    refresh?.props.onPress?.();
    pull.props.refreshControl?.props.onRefresh();
    for (let index = 0; index < 10; index++) await Promise.resolve();
    expect(onManualRefresh).toHaveBeenCalledTimes(1);
  });

  it.each(['claimable', 'pools'] as const)('retains a clickable Refresh for embedded %s', assetCategory => {
    const onEmbeddedRefresh = jest.fn();
    const content = React.createElement(View);
    const { root } = renderHome({ kind: 'loading' }, account, {
      assetCategory,
      ...(assetCategory === 'pools' ? { poolsContent: content } : { claimableContent: content }),
      onClaimablePullRefresh: onEmbeddedRefresh,
    });
    const button = findElement(root, node => node.type === RefreshAction);
    expect(button?.props).toMatchObject({ label: 'preferences.refresh', disabled: false });
    button?.props.onPress?.();
    expect(onEmbeddedRefresh).toHaveBeenCalledTimes(1);
  });

  it('offers a clickable retry from the cached failure hint, without duplicating the request', async () => {
    const { root, onManualRefresh } = renderHome({
      kind: 'ready', stale: true, refreshing: false, refreshFailed: true,
      snapshot: { status: 'active', address: account.address, balances: [], hiddenLiquidityPoolShareCount: 0 },
    });
    const notice = findElement(root, node => node.type === BalanceFreshnessNotice)!;
    const rendered = BalanceFreshnessNotice(notice.props as React.ComponentProps<typeof BalanceFreshnessNotice>);
    expect(findElement(rendered, node => node.props.children === 'balance.cache.failed')).toBeDefined();
    const retry = findElement(rendered, node => node.type === NativeButton && node.props.label === 'balance.cache.retry');
    expect(retry).toBeDefined();
    retry?.props.onPress?.();
    findElement(root, node => node.type === RefreshAction)?.props.onPress?.();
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

    const retry = state?.props.action as React.ReactElement<{ label: string; onPress: () => void }>;
    expect(retry.props.label).toBe('balance.cache.retry');
    retry.props.onPress();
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

  it.each([1, 1.5])('keeps native XLM first inside the finance list at font scale %s', fontScale => {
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
    const layout = screenChildren.find(child => child.type === View)!;
    expect(layout.type).toBe(View);
    const regions = React.Children.toArray(layout.props.children) as React.ReactElement<NodeProps>[];
    expect(regions.map(region => region.type)).toEqual([ScrollView, ScrollView]);
    for (const region of regions) {
      expect(findElement(region, element => element.type === BalanceFreshnessNotice)).toBeUndefined();
    }
    expect(findElement(regions[0], element => element.type === NativeAssetRow)).toBeUndefined();
    const assetGroup = findElement(regions[1], element => element.type === AssetList);
    expect(findElement(assetGroup, element => element.type === NativeAssetRow)?.props.line).toMatchObject({
      asset: { kind: 'native', code: 'XLM' },
    });
    expect(regions[1].props.stickyHeaderIndices).toBeUndefined();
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
      const layout = React.Children.toArray(root.props.children).find(child => React.isValidElement(child) && child.type === View) as React.ReactElement<NodeProps>;
      const regions = React.Children.toArray(layout.props.children) as React.ReactElement<NodeProps>[];
      expect(regions.map(region => region.type)).toEqual([ScrollView, ScrollView]);
      expect(findElement(regions[0], element => element.type === NativeAssetRow)).toBeUndefined();
      const assets = React.Children.toArray(regions[1].props.children) as React.ReactElement<NodeProps>[];
      expect(assets.map(element => element.type)).toEqual([AssetList]);
      const native = findElement(assets[0], node => node.type === NativeAssetRow) as React.ReactElement<React.ComponentProps<typeof NativeAssetRow>>;
      expect(native.props.balanceStatus).toBe('failed');
      expect(findElement(root, element => element.type === RefreshAction)?.props.label).toBe('balance.cache.retry');
      const status = findElement(NativeAssetRow(native.props), element =>
        element.props.children === 'balance.cache.staleLabelFailed');
      expect(status?.props).toMatchObject({ accessibilityLabel: 'balance.cache.failed', accessibilityLiveRegion: 'polite' });
      expect(native.props.line).toBe(snapshot.balances[0]);
      const xlmIcon = findElement(NativeAssetRow(native.props), element => element.type === TokenAssetIcon);
      expect(xlmIcon?.props).toMatchObject({ asset: snapshot.balances[0].asset, size: 40 });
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

  it('embeds the mainnet XLM quote in the first asset row instead of a separate fixed row', () => {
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
    const pinned = findElement(root, node => node.type === NativeAssetRow);
    expect(pinned?.props).toMatchObject({ currency: 'USD', availableFiat: '5.00' });
    expect(pinned?.props.reserveFiat).toBeUndefined();
  });

  it('combines first-row XLM, the brand header and in-place Claimable without swapping the scroll regions', () => {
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
    const tokenLayout = React.Children.toArray(tokens.props.children).find(child => React.isValidElement(child) && child.type === View) as React.ReactElement<NodeProps>;
    const tokenRegions = React.Children.toArray(tokenLayout.props.children) as React.ReactElement<NodeProps>[];
    expect(tokenRegions.map(region => region.type)).toEqual([ScrollView, ScrollView]);
    for (const region of tokenRegions) {
      expect(findElement(region, node => node.type === BalanceFreshnessNotice)).toBeUndefined();
    }
    const primaryHeader = findElement(tokens, node => node.type === PrimaryTabHeader);
    expect(findElement(primaryHeader?.props.mark, node => node.type === AppBrandMark)).toBeDefined();
    expect(findElement(tokenRegions[0], node => node.type === PrimaryTabHeader)).toBeUndefined();
    expect(findElement(tokens, node => node.type === ListLoadingPlaceholder)).toBeUndefined();
    expect(findElement(tokenRegions[1], node => node.type === NativeAssetRow)).toBeDefined();
    expect(findElement(tokenRegions[1], node => node.type === AssetList)?.props.hiddenLiquidityPoolShareCount).toBe(2);
    findElement(
      tokenRegions[0],
      node => node.type === Pressable && node.props.accessibilityLabel === 'claimable.category.choose',
    )?.props.onPress?.();
    expect(openCategory).toHaveBeenCalledTimes(1);
    const options = findElement(tokenRegions[0], node =>
      node.type === Pressable && node.props.accessibilityLabel === 'home.assetOptions.title',
    );
    expect(findElement(options, node => node.type === AppIcon)?.props).toMatchObject({ name: 'listFilter', size: 18 });

    const claimable = renderHome(state, account, {
      assetCategory: 'claimable',
      claimableContent: content,
      onClaimablePullRefresh: refreshClaimable,
    }).root;
    const claimableLayout = React.Children.toArray(claimable.props.children).find(child => React.isValidElement(child) && child.type === View) as React.ReactElement<NodeProps>;
    const claimableRegions = React.Children.toArray(claimableLayout.props.children) as React.ReactElement<NodeProps>[];
    expect(claimableRegions.map(region => region.type)).toEqual([ScrollView, ScrollView]);
    expect(findElement(claimableLayout, node => node.type === BalanceFreshnessNotice)).toBeUndefined();
    const claimableHeader = findElement(claimable, node => node.type === PrimaryTabHeader);
    expect(findElement(claimableHeader?.props.mark, node => node.type === AppBrandMark)).toBeDefined();
    expect(findElement(claimableRegions[1], node => node.type === AssetList)).toBeUndefined();
    expect(findElement(claimableRegions[1], node => node.type === NativeAssetRow)).toBeUndefined();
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
      const tokenRefresh = findElement(tokens.root, node => node.type === ScrollView && !!node.props.refreshControl)!;
      tokenRefresh.props.refreshControl?.props.onRefresh();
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
      const embeddedScroll = findElement(embedded.root, node => node.type === ScrollView && !!node.props.refreshControl)!;
      embeddedScroll.props.refreshControl?.props.onRefresh();
      tokenRefresh.props.refreshControl?.props.onRefresh();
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
