import { renderBottomSheetFrame } from '@ui/components/BottomSheet/__tests__/renderBottomSheetFrame';
import { BottomSheet } from '@ui/components/BottomSheet';
import { AppIcon } from '@ui/components/AppIcon';
import { ListQueryHeader, ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectableChip } from '@ui/components/SelectableChip';
import { defaultTheme } from '@ui/theme';
import React from 'react';
import { AppState, FlatList, Pressable, ScrollView, StyleSheet, TextInput, type AppStateStatus, type ViewStyle, type StyleProp } from 'react-native';
import type { AccountRecord } from '@capabilities/account/types';
import type { BalanceProductDependencies } from '@capabilities/balance/BalanceCacheHydration';
import { InMemoryBalanceCacheRepository } from '../../../platform/persistence/memory/InMemoryBalanceCacheRepository';
import { AssetDetailsSheet } from '../../home/AssetDetailsSheet';
import type { BalanceDisplayState } from '../../home/balanceReadModel';
import { useBalanceDisplay } from '../../home/useBalanceDisplay';
import { ManageAssetsScreen } from '../ManageAssetsScreen';
import {
  prepareTrustlineProductReview,
  submitTrustlineProductReview,
  type TrustlineProductDependencies,
  type TrustlineSubmissionResult,
} from '../trustlineProductFlow';
import type { TrustlineReview } from '@capabilities/trustline/buildTrustlineReview';
import { AddAssetSheet } from '../AddAssetSheet';
import { BottomSheetHeader } from '@ui/components/BottomSheet';
import { CatalogIconPreload } from '../CatalogIconPreload';
import type { TokenIconPort } from '@capabilities/assets/TokenIcons';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { createTokenIconPort } from '../../../platform/assets/TokenIconPort';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import {
  createTransientPassphraseBuffer,
  type PassphraseInputHandle,
} from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { NativeButton } from '@ui/components/NativeButton';
import { loadBalanceSnapshot } from '@capabilities/balance/loadBalanceSnapshot';
import { captureAccountRouteSession, type SwapCurrentSelection } from '../../../app/navigation/swapCurrentSession';

type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void; setter?: (next: unknown) => void };
let mockSlots: Slot[] = [];
let mockCursor = 0;
let mockEffects: Array<() => void> = [];
let mockFocused = true;
let mockBlur: (() => void) | undefined;
let mockIconPort: TokenIconPort | undefined;
const mockTokenMetadata = {
  enabled: false,
  readDomain: jest.fn<string | undefined, [{ issuer: string }]>(),
};
jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({
    service: mockIconPort ?? { readDomain: mockTokenMetadata.readDomain },
    snapshot: mockIconPort?.getSnapshot() ?? { enabled: mockTokenMetadata.enabled },
  }),
}));
beforeEach(() => {
  mockIconPort = undefined;
  mockTokenMetadata.enabled = false;
  mockTokenMetadata.readDomain.mockReset();
});

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useCallback: (fn: unknown, deps: readonly unknown[]) => {
    const i = mockCursor++;
    if (!mockSlots[i]?.deps?.every((value, index) => Object.is(value, deps[index]))) {
      mockSlots[i] = { value: fn, deps };
    }
    return mockSlots[i].value;
  },
  useMemo: (factory: () => unknown, deps: readonly unknown[]) => {
    const i = mockCursor++;
    if (!mockSlots[i]?.deps?.every((value, index) => Object.is(value, deps[index]))) {
      mockSlots[i] = { value: factory(), deps };
    }
    return mockSlots[i].value;
  },
  useState: (initial: unknown) => {
    const i = mockCursor++;
    if (!mockSlots[i]) mockSlots[i] = { value: initial };
    const slot = mockSlots[i];
    slot.setter ??= (next: unknown) => {
      slot.value = typeof next === 'function' ? next(slot.value) : next;
    };
    return [slot.value, slot.setter];
  },
  useRef: (initial: unknown) => {
    const i = mockCursor++;
    if (!mockSlots[i]) mockSlots[i] = { value: { current: initial } };
    return mockSlots[i].value;
  },
  useEffect: (effect: () => (() => void) | undefined, deps: readonly unknown[]) => {
    const i = mockCursor++;
    if (mockSlots[i]?.deps?.every((value, index) => Object.is(value, deps[index]))) return;
    const previous = mockSlots[i]?.cleanup;
    mockSlots[i] = { deps };
    mockEffects.push(() => {
      previous?.();
      mockSlots[i].cleanup = effect();
    });
  },
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockFocused,
  useFocusEffect: (effect: () => () => void) => {
    if (mockFocused && !mockBlur) mockBlur = effect();
  },
}));
jest.mock('../trustlineProductFlow', () => ({
  prepareTrustlineProductReview: jest.fn(),
  submitTrustlineProductReview: jest.fn(),
}));
jest.mock('@capabilities/balance/loadBalanceSnapshot', () => ({
  loadBalanceSnapshot: jest.fn(async () => ({ status: 'inactive' })),
}));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('../../home/useBalanceDisplay', () => ({ useBalanceDisplay: jest.fn() }));
const display = jest.mocked(useBalanceDisplay);
const issuer = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const asset = { kind: 'credit' as const, code: 'usd', issuer };
const account: AccountRecord = {
  id: 'a',
  address: 'GA',
  networkId: 'stellar-testnet',
  identityKind: 'classic',
  label: 'A',
  hidden: false,
  sortOrder: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const dependencies: BalanceProductDependencies = {
  cache: new InMemoryBalanceCacheRepository(),
  gateway: { loadAccountBalances: jest.fn() },
  networkId: account.networkId,
  now: () => new Date(0),
};
const ready = (balance = '0.0000000', stale = false): BalanceDisplayState => ({
  kind: 'ready',
  snapshot: {
    status: 'active',
    address: account.address,
    balances: [{ asset, balance, buyingLiabilities: '0', sellingLiabilities: '0', isAuthorized: true }],
    hiddenLiquidityPoolShareCount: 0,
  },
  stale,
  refreshing: false,
  refreshFailed: stale,
  lastSuccessfulUpdateAt: new Date(0),
});
type Props = {
  children?: React.ReactNode;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { checked?: boolean; disabled?: boolean };
  style?: StyleProp<ViewStyle>;
  name?: string;
  title?: string;
  onPress?: () => void;
  onChangeText?: (value: string) => void;
  label?: string;
  onPresenceChange?: (present: boolean) => void;
  ref?: { current: PassphraseInputHandle | null };
  placeholder?: string;
  disabled?: boolean;
  canSend?: boolean;
  canRemove?: boolean;
  spendable?: string;
  value?: string;
  canSign?: boolean;
  active?: boolean;
  cachedOnly?: boolean;
  selected?: boolean;
  onViewableItemsChanged?: (info: { viewableItems: { key: string; isViewable: boolean }[] }) => void;
  asset?: { code: string; issuer: string };
  state?: BalanceDisplayState;
  avoidAndroidKeyboard?: boolean;
  keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
  stickyHeaderIndices?: readonly number[];
  ListHeaderComponent?: React.ReactNode;
  ListFooterComponent?: React.ReactNode;
  ListEmptyComponent?: React.ReactNode;
  data?: readonly { code: string; issuer: string }[];
  renderItem?: (info: { item: { code: string; issuer: string }; index: number }) => React.ReactNode;
};
function children(root: React.ReactElement<Props>): React.ReactNode[] {
  if (root.type === SelectableChip) return [SelectableChip(root.props as React.ComponentProps<typeof SelectableChip>)];
  if (root.type === ListSearchField) return [ListSearchField(root.props as React.ComponentProps<typeof ListSearchField>)];
  if (root.type === BottomSheet) {
    const sheet = renderBottomSheetFrame(root.props as React.ComponentProps<typeof BottomSheet>);
    return [sheet.props.swipeHeader, ...React.Children.toArray(root.props.children)];
  }
  if (root.type !== FlatList) return React.Children.toArray(root.props.children);
  const data = root.props.data ?? [];
  return [
    root.props.ListHeaderComponent,
    ...(data.length > 0
      ? data.map((item, index) => root.props.renderItem?.({ item, index }))
      : [root.props.ListEmptyComponent]),
    root.props.ListFooterComponent,
  ];
}
function find(
  root: React.ReactNode,
  predicate: (node: React.ReactElement<Props>) => boolean,
): React.ReactElement<Props> | undefined {
  if (!React.isValidElement<Props>(root)) return undefined;
  if (predicate(root)) return root;
  let found: React.ReactElement<Props> | undefined;
  children(root).forEach(child => {
    found ??= find(child, predicate);
  });
  return found;
}
function hasText(root: React.ReactNode, text: string): boolean {
  if (root === text) return true;
  if (!React.isValidElement<Props>(root)) return false;
  return children(root).some(child => hasText(child, text));
}
function button(root: React.ReactNode, text: string) {
  const found = find(root, node => node.type === Pressable && (node.props.accessibilityLabel === text || hasText(node, text)));
  if (!found) throw new Error(`missing-button:${text}`);
  return found;
}
function render<T>(fn: () => T): T {
  mockCursor = 0;
  return fn();
}
function effects() {
  const pending = mockEffects;
  mockEffects = [];
  mockFocused = true;
  mockBlur = undefined;
  pending.forEach(effect => effect());
}
async function settle() {
  for (let i = 0; i < 15; i++) await Promise.resolve();
}
beforeEach(() => {
  mockSlots = [];
  mockCursor = 0;
  mockEffects = [];
  display.mockReturnValue({ hasFreshInactiveSnapshot: () => false, revalidating: false, state: ready(), refresh: jest.fn() });
});
afterEach(() => {
  mockBlur?.();
  mockSlots.forEach(slot => slot.cleanup?.());
  jest.restoreAllMocks();
});

describe('asset sheet current balance integration', () => {
  it('passes the lifecycle and invalidation inputs and disables actions for stale/error/watch-only details', () => {
    const props = {
      account,
      asset,
      balanceDependencies: dependencies,
      active: true,
      invalidationRevision: 7,
      visible: true,
      canSign: true,
      copyPublicText: jest.fn(async () => undefined),
      onClose: jest.fn(),
      onSend: jest.fn(),
      onRemove: jest.fn(),
    };
    const issued = (root: React.ReactNode) =>
      find(root, node => typeof node.type === 'function' && node.type.name === 'IssuedAsset');
    let root = render(() => AssetDetailsSheet(props));
    expect(display).toHaveBeenLastCalledWith(account, dependencies, true, 7);
    expect(issued(root)?.props).toMatchObject({ canSend: false, canRemove: true });
    display.mockReturnValue({
      hasFreshInactiveSnapshot: () => false, revalidating: false,
      state: ready('1.0000000', true),
      refresh: jest.fn(),
    });
    root = render(() => AssetDetailsSheet(props));
    expect(issued(root)?.props).toMatchObject({ canSend: false, canRemove: false });
    display.mockReturnValue({ hasFreshInactiveSnapshot: () => false, revalidating: false, state: ready('1.0000000'), refresh: jest.fn() });
    expect(issued(render(() => AssetDetailsSheet({ ...props, canSign: false })))?.props.canSend).toBe(false);
    render(() => AssetDetailsSheet({ ...props, active: false }));
    expect(display).toHaveBeenLastCalledWith(account, dependencies, false, 7);
    const refresh = jest.fn();
    display.mockReturnValue({
      hasFreshInactiveSnapshot: () => false, revalidating: false,
      state: { kind: 'error', message: 'offline' },
      refresh,
    });
    root = render(() => AssetDetailsSheet(props));
    expect(issued(root)).toBeUndefined();
    const header = find(root, node => node.type === BottomSheetHeader);
    expect(header).toBeDefined();
    const chrome = BottomSheetHeader(header!.props as React.ComponentProps<typeof BottomSheetHeader>);
    button(chrome, 'preferences.refresh').props.onPress?.();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('renders curated source filters as compact labels with no check or reserved space', () => {
    const mainnet = { ...account, networkId: 'stellar-mainnet' };
    const props = {
      account: mainnet, balanceDependencies: { ...dependencies, networkId: mainnet.networkId },
      catalog: { read: jest.fn() }, active: true, visible: true, invalidationRevision: 0,
      onClose: jest.fn(), onAddAndSign: jest.fn(),
    };
    const lobstr = (root: React.ReactNode) => find(root, node => node.type === Pressable && node.props.accessibilityRole === 'checkbox' && hasText(node, 'Lobstr'));
    const selected = lobstr(render(() => AddAssetSheet(props)));
    expect(selected?.props.accessibilityState?.checked).toBe(true);
    const style = (selected?.props as React.ComponentProps<typeof Pressable>).style;
    expect(StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style)).toMatchObject({
      borderColor: defaultTheme.colors.actionPrimary, backgroundColor: defaultTheme.colors.surface, borderRadius: 12,
    });
    expect(React.Children.count(selected?.props.children)).toBe(1);
    expect(find(selected, node => node.type === AppIcon && node.props.name === 'check')).toBeUndefined();
    selected?.props.onPress?.();
    const unselected = lobstr(render(() => AddAssetSheet(props)));
    expect(unselected?.props.accessibilityState?.checked).toBe(false);
    expect(React.Children.count(unselected?.props.children)).toBe(1);
    expect(find(unselected, node => node.type === AppIcon && node.props.name === 'check')).toBeUndefined();
  });

  it('keeps the last source selected under rapid taps and unlocks it when another is selected', async () => {
    const mainnet = { ...account, networkId: 'stellar-mainnet' };
    const loadSource = jest.fn(async (_network: string, id: string) => ({
      assets: [{ code: id === 'stellarexpert' ? 'EXPERT' : 'OTHER', issuer }],
      fromCache: false, stale: false, refreshFailed: false,
    }));
    const props = {
      account: mainnet, balanceDependencies: { ...dependencies, networkId: mainnet.networkId },
      catalog: { read: jest.fn(), loadSource }, active: true, visible: true, invalidationRevision: 0,
      onClose: jest.fn(), onAddAndSign: jest.fn(),
    };
    const sheet = () => render(() => AddAssetSheet(props));
    const source = (root: React.ReactNode, name: string) => find(root, node =>
      node.type === Pressable && node.props.accessibilityRole === 'checkbox' && hasText(node, name),
    )!;

    sheet(); effects(); await settle();
    const initial = sheet();
    // Exercise queued callbacks from before the chips updated their disabled state.
    source(initial, 'Lobstr').props.onPress!();
    source(initial, 'Soroswap').props.onPress!();
    source(initial, 'StellarExpert').props.onPress!();
    sheet(); effects(); await settle();

    const remaining = sheet();
    expect(source(remaining, 'Lobstr').props.accessibilityState?.checked).toBe(false);
    expect(source(remaining, 'Soroswap').props.accessibilityState?.checked).toBe(false);
    const last = source(remaining, 'StellarExpert');
    expect(last.props.accessibilityState).toEqual({ checked: true, disabled: true });
    expect(last.props.disabled).toBe(true);
    find(remaining, node => node.props.asset?.code === 'EXPERT')!.props.onPress!();
    const reads = loadSource.mock.calls.length;
    last.props.onPress!();
    expect(button(sheet(), 'trustlines.review.title').props.disabled).toBe(false);
    effects(); await settle();
    expect(loadSource).toHaveBeenCalledTimes(reads);

    source(sheet(), 'Lobstr').props.onPress!();
    const unlocked = source(sheet(), 'StellarExpert');
    expect(unlocked.props.accessibilityState).toEqual({ checked: true, disabled: false });
    unlocked.props.onPress!();
    const changed = sheet();
    expect(source(changed, 'StellarExpert').props.accessibilityState?.checked).toBe(false);
    expect(source(changed, 'Lobstr').props.accessibilityState).toEqual({ checked: true, disabled: true });
  });

  it('intersects source selection and keyword, and clears only the keyword without fetching again', async () => {
    const mainnet = { ...account, networkId: 'stellar-mainnet' };
    const loadSource = jest.fn(async (_network: string, id: string) => ({
      assets: [{ code: id === 'lobstr' ? 'LONLY' : 'OTHER', issuer }], fromCache: false,
      stale: false, refreshFailed: false,
    }));
    const props = {
      account: mainnet, balanceDependencies: { ...dependencies, networkId: mainnet.networkId },
      catalog: { read: jest.fn(), loadSource }, active: true, visible: true, invalidationRevision: 0,
      onClose: jest.fn(), onAddAndSign: jest.fn(),
    };
    const sheet = () => render(() => AddAssetSheet(props));
    const source = (root: React.ReactNode) =>
      find(root, node => node.type === Pressable && node.props.accessibilityRole === 'checkbox' && hasText(node, 'Lobstr'));
    sheet(); effects(); await settle();
    const initial = sheet();
    source(initial)!.props.onPress!();
    find(initial, node => node.type === ListSearchField)!.props.onChangeText!('LONLY');
    sheet(); effects(); await settle();
    const filtered = sheet();
    expect(hasText(filtered, 'trustlines.add.noMatch')).toBe(true);
    const reads = loadSource.mock.calls.length;
    button(filtered, 'common.clearSearch').props.onPress!();
    const restored = sheet();
    expect(source(restored)!.props.accessibilityState?.checked).toBe(false);
    expect(find(restored, node => node.type === FlatList)?.props.data?.map(row => row.code)).toEqual(['OTHER']);
    effects(); await settle();
    expect(loadSource).toHaveBeenCalledTimes(reads);
  });

  it('scrolls catalog search, sources and results in one keyboard-friendly list', () => {
    const props = {
      account: { ...account, networkId: 'stellar-mainnet' },
      balanceDependencies: { ...dependencies, networkId: 'stellar-mainnet' },
      catalog: { read: jest.fn() },
      active: true,
      visible: true,
      invalidationRevision: 0,
      onClose: jest.fn(),
      onAddAndSign: jest.fn(),
    };
    let root = render(() => AddAssetSheet(props));
    let list = find(root, node => node.type === FlatList);
    expect(list).toBeDefined();
    expect(find(root, node => node.type === BottomSheet)?.props.title).toBe('trustlines.add.title');
    const search = (node: React.ReactElement<Props>) => node.type === TextInput && node.props.placeholder === 'trustlines.add.search';
    const source = (node: React.ReactElement<Props>) => node.props.accessibilityRole === 'checkbox';
    expect(hasText(root, 'trustlines.add.listDescription')).toBe(false);
    const controls = find(list?.props.ListHeaderComponent, node => node.type === ListQueryHeader);
    const [searchRow, sourceRow] = React.Children.toArray(controls?.props.children);
    expect(find(searchRow, search)).toBeDefined();
    expect(find(sourceRow, source)).toBeDefined();
    expect(root.props.avoidAndroidKeyboard).toBe(true);
    expect(list?.props.keyboardShouldPersistTaps).toBe('handled');
    expect(list?.props.stickyHeaderIndices).toBeUndefined();
    expect(find(root, node => node.type === ScrollView)).toBeUndefined();
    expect(hasText(list, 'trustlines.review.title')).toBe(false);
    expect(button(root, 'trustlines.review.title')).toBeDefined();
    expect(find(list?.props.ListHeaderComponent, node => node.props.accessibilityLabel === 'trustlines.add.manual')).toBeUndefined();
    expect(find(button(root, 'trustlines.add.manual'), node => node.type === AppIcon && node.props.name === 'keyboard'))
      .toBeDefined();

    button(root, 'trustlines.add.manual').props.onPress?.();
    root = render(() => AddAssetSheet(props));
    list = find(root, node => node.type === FlatList);
    expect(find(root, search)).toBeUndefined();
    expect(find(root, source)).toBeUndefined();
    expect(hasText(list?.props.ListHeaderComponent, 'trustlines.add.manualDescription')).toBe(false);
    const load = button(root, 'trustlines.add.load');
    expect(load.props.disabled).toBe(true);
    expect(StyleSheet.flatten(load.props.style)).toMatchObject({
      minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: defaultTheme.colors.border,
    });
    expect(find(button(root, 'trustlines.add.list'), node => node.type === AppIcon && node.props.name === 'list'))
      .toBeDefined();
    expect(find(list?.props.ListHeaderComponent, node => node.props.placeholder === 'https://example.com')).toBeDefined();
    expect(
      find(list?.props.ListFooterComponent, node => node.props.placeholder === 'trustlines.add.assetCodePlaceholder'),
    ).toBeDefined();
    expect(
      find(list?.props.ListFooterComponent, node => node.props.placeholder === 'trustlines.add.issuerPlaceholder'),
    ).toBeDefined();
    expect(find(root, node => node.type === ScrollView)).toBeUndefined();
    expect(hasText(list, 'trustlines.review.title')).toBe(false);
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
  });

  it('can type in the list header and tap the exact filtered asset before submitting', async () => {
    const mainnet = { ...account, networkId: 'stellar-mainnet' };
    const selected = { code: 'ZED', issuer };
    const loadSource = jest.fn(async (_networkId: string, id: string) => ({
      assets: id === 'lobstr' ? [{ code: 'AAA', issuer }, selected] : [],
      fromCache: false, stale: false, refreshFailed: false,
    }));
    const onAddAndSign = jest.fn();
    const props = {
      account: mainnet,
      balanceDependencies: { ...dependencies, networkId: mainnet.networkId },
      catalog: { read: jest.fn(), loadSource },
      active: true,
      visible: true,
      invalidationRevision: 0,
      onClose: jest.fn(),
      onAddAndSign,
    };
    const show = () => render(() => AddAssetSheet(props));
    const list = (root: React.ReactNode) => find(root, node => node.type === FlatList)!;
    const row = (root: React.ReactNode) => find(root, node => node.props.asset?.code === 'ZED')!;
    show(); effects(); await settle();
    let root = show();
    expect(list(root).props.data?.map(item => item.code)).toEqual(['AAA', 'ZED']);
    const search = find(list(root).props.ListHeaderComponent, node => node.type === TextInput
      && node.props.accessibilityLabel === 'trustlines.add.search')!;
    search.props.onChangeText?.('zed');
    root = show();
    expect(list(root).props.data?.map(item => item.code)).toEqual(['ZED']);
    expect(list(root).props.keyboardShouldPersistTaps).toBe('handled');
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);

    row(list(root)).props.onPress?.();
    root = show();
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(false);
    expect(onAddAndSign).not.toHaveBeenCalled();
    button(root, 'trustlines.review.title').props.onPress?.();
    expect(onAddAndSign).toHaveBeenCalledWith(selected);
  });

  it('lets Testnet open the unconfigured list without reading Mainnet sources, then return to Manual', () => {
    const read = jest.fn();
    const props = {
      account,
      balanceDependencies: dependencies,
      catalog: { read },
      active: true,
      visible: true,
      invalidationRevision: 0,
      onClose: jest.fn(),
      onAddAndSign: jest.fn(),
    };
    let root = render(() => AddAssetSheet(props));
    effects();
    expect(button(root, 'trustlines.add.list').props.disabled).not.toBe(true);
    button(root, 'trustlines.add.list').props.onPress?.();
    root = render(() => AddAssetSheet(props));
    expect(hasText(root, 'trustlines.add.networkListUnavailable')).toBe(true);
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
    expect(read).not.toHaveBeenCalled();
    button(root, 'trustlines.add.manual').props.onPress?.();
    root = render(() => AddAssetSheet(props));
    expect(
      find(root, node => node.type === TextInput && node.props.placeholder === 'trustlines.add.assetCodePlaceholder'),
    ).toBeDefined();
  });

  it('uses a cold skeleton then retains catalog rows during a same-scope refresh without disk cache', async () => {
    const item = { code: 'USDC', issuer };
    const mainnet = { ...account, networkId: 'stellar-mainnet' };
    const loadSource = jest.fn(async () => ({ assets: [item], fromCache: false, stale: false, refreshFailed: false }));
    const props = {
      account: mainnet,
      balanceDependencies: { ...dependencies, networkId: mainnet.networkId },
      catalog: { read: jest.fn(), loadSource },
      active: true,
      visible: true,
      invalidationRevision: 0,
      onClose: jest.fn(),
      onAddAndSign: jest.fn(),
    };
    const sheet = () => render(() => AddAssetSheet(props));
    const skeleton = (root: React.ReactNode) => find(root, node => node.type === ListLoadingPlaceholder);
    const list = (root: React.ReactNode) => find(root, node => node.type === FlatList)?.props.data;
    expect(skeleton(sheet())).toBeDefined();
    effects();
    await settle();
    const readyList = sheet();
    expect(skeleton(readyList)).toBeUndefined();
    expect(list(readyList)).toEqual([expect.objectContaining(item)]);
    loadSource.mockImplementation(async () => { throw new Error('offline'); });
    find(readyList, node => node.props.accessibilityLabel === 'preferences.refresh')?.props.onPress?.();
    sheet();
    effects();
    const pending = sheet();
    expect(skeleton(pending)).toBeUndefined();
    expect(list(pending)).toEqual([expect.objectContaining(item)]);
    await settle();
    const failed = sheet();
    expect(list(failed)).toEqual([expect.objectContaining(item)]);
    expect(hasText(failed, 'trustlines.add.refreshFailedNotice')).toBe(true);
  });

  it('warms a bounded forward window only after visibility, skips gaps on a jump and reuses the disk icon', async () => {
    const assets = Array.from({ length: 80 }, (_, i) => ({ code: 'T' + i, issuer }));
    const mainnet = { ...account, networkId: 'stellar-mainnet' };
    const props = {
      account: mainnet, balanceDependencies: dependencies, visible: true, active: true, invalidationRevision: 0,
      onClose: jest.fn(), onAddAndSign: jest.fn(),
      catalog: { read: jest.fn(), loadSource: jest.fn(async () => ({
        assets, fromCache: false, stale: false, refreshFailed: false,
      })) },
    };
    const uri = 'data:image/png;base64,aGVsbG8=';
    const image = { mimeType: 'image/png' as const, dataUri: uri };
    const stored = new Map<string, { mimeType: "image/png" | "image/jpeg"; dataUri: string; sourceUrl: string; savedAtUnixMs: number }>();
    const readIcon = jest.fn(async () => image);
    const resolveMetadata = jest.fn();
    const icons = createTokenIconPort({
      networkId: mainnet.networkId, initialEnabled: true, now: () => 1000,
      diskCache: {
        read: jest.fn(async key => stored.get(key)),
        write: jest.fn(async (key, sourceUrl, bytes) => { stored.set(key, { ...bytes, sourceUrl, savedAtUnixMs: 1000 }); }),
        remove: jest.fn(), close: jest.fn(), setEnabled: jest.fn(),
      },
      metadata: { peek: () => ({ source: 'curated', icons: ['https://example.org/art.png'] }), resolve: resolveMetadata, close: jest.fn() },
      transport: { available: true, close: jest.fn(), readText: jest.fn(), readIcon },
    });
    mockIconPort = icons;
    const sheet = () => render(() => {
      const tree = AddAssetSheet(props);
      const preload = find(tree, node => node.type === CatalogIconPreload)!;
      CatalogIconPreload(preload.props as React.ComponentProps<typeof CatalogIconPreload>);
      return tree;
    });
    sheet(); effects(); await settle();
    sheet(); effects(); await new Promise<void>(resolve => setImmediate(resolve));
    expect(readIcon).not.toHaveBeenCalled();
    const view = async (index: number) => {
      find(sheet(), node => node.type === FlatList)!.props.onViewableItemsChanged!({
        viewableItems: [{ key: 'T' + index + ':' + issuer, isViewable: true }],
      });
      sheet(); effects(); await new Promise<void>(resolve => setImmediate(resolve));
    };
    await view(0);
    expect(stored.size).toBe(32);
    expect(await icons.readCachedIcon?.({ kind: 'credit', ...assets[32] }, new AbortController().signal)).toBe(uri);
    await view(75);
    expect(stored.size).toBe(36);
    expect(await icons.readCachedIcon?.({ kind: 'credit', ...assets[74] }, new AbortController().signal)).toBeUndefined();
    expect(resolveMetadata).not.toHaveBeenCalled();
    expect(icons.readIcon({ kind: 'credit', ...assets[79] })).toBeUndefined();

    const list = find(sheet(), node => node.type === FlatList)!.props;
    const row = list.renderItem!({ item: assets[79], index: 79 }) as React.ReactElement<Props>;
    const icon = find((row.type as React.FunctionComponent<Props>)(row.props) as React.ReactNode,
      node => node.type === TokenAssetIcon)!;
    expect(icon.props.cachedOnly).toBe(true);
    const last = { kind: 'credit' as const, ...assets[79] };
    expect(await icons.readCachedIcon?.(last, new AbortController().signal)).toBe(uri);
    expect(await icons.loadIcon(last, new AbortController().signal)).toBe(uri);
    expect(readIcon).toHaveBeenCalledTimes(36);
    icons.close();
  });

  it.each(['close', 'background', 'manual', 'search', 'source', 'network', 'consent'] as const)(
    'aborts the independent queue on %s and ignores a late completion',
    async change => {
      const assets = Array.from({ length: 24 }, (_, i) => ({ code: 'T' + i, issuer }));
      const props = {
        account: { ...account, networkId: 'stellar-mainnet' }, balanceDependencies: dependencies, visible: true, active: true,
        invalidationRevision: 0, onClose: jest.fn(), onAddAndSign: jest.fn(),
        catalog: { read: jest.fn(), loadSource: jest.fn(async () => ({ assets, fromCache: false, stale: false, refreshFailed: false })) },
      };
      let enabled = true;
      let resolveFirst!: () => void;
      const prefetchIcon = jest.fn<Promise<void>, Parameters<TokenIconPort['loadIcon']>>()
        .mockImplementationOnce(() => new Promise(resolve => { resolveFirst = () => resolve(); }))
        .mockResolvedValue(undefined);
      mockIconPort = {
        available: true, subscribe: () => () => {}, getSnapshot: () => ({ enabled, revision: 0, retryRevision: 0 }),
        prefetchIcon, loadIcon: jest.fn(), readIcon: jest.fn(), readDomain: jest.fn(), rejectIcon: jest.fn(), close: jest.fn(),
        setEnabled: jest.fn(), setReadable: jest.fn(),
      };
      const sheet = () => render(() => {
        const tree = AddAssetSheet(props);
        const preload = find(tree, node => node.type === CatalogIconPreload)!;
        CatalogIconPreload(preload.props as React.ComponentProps<typeof CatalogIconPreload>);
        return tree;
      });
      sheet(); effects(); await settle();
      sheet(); effects(); await settle();
      find(sheet(), node => node.type === FlatList)!.props.onViewableItemsChanged!({
        viewableItems: [{ key: 'T0:' + issuer, isViewable: true }],
      });
      sheet(); effects(); await settle();
      expect(prefetchIcon.mock.calls.map(([a]) => a.code)).toEqual(['T1']);
      const firstSignal = prefetchIcon.mock.calls[0][1];
      switch (change) {
        case 'close': props.visible = false; break;
        case 'background': props.active = false; break;
        case 'manual': button(sheet(), 'trustlines.add.manual').props.onPress!(); break;
        case 'search': find(sheet(), n => n.props.accessibilityLabel === 'trustlines.add.search')!.props.onChangeText!('T20'); break;
        case 'source': find(sheet(), n => n.props.accessibilityRole === 'checkbox')!.props.onPress!(); break;
        case 'network': props.account = { ...props.account, networkId: 'stellar-testnet' }; break;
        case 'consent': enabled = false; break;
      }
      sheet(); effects(); await settle();
      expect(firstSignal.aborted).toBe(true);
      resolveFirst(); await settle();
      if (change !== 'source') expect(prefetchIcon).toHaveBeenCalledTimes(1);
    },
  );

  it('hydrates a Mainnet source before a failing refresh, retains manual trustline authorization and retries explicitly', async () => {
    const selected = { code: 'Usd', issuer };
    const readCachedSource = jest.fn((_networkId: string, sourceId: string) =>
      sourceId === 'lobstr' ? { assets: [selected], fromCache: true, stale: true, refreshFailed: false } : undefined,
    );
    const loadSource = jest.fn(async () => {
      throw new Error('offline');
    });
    const read = jest.fn();
    const mainnet = { ...account, networkId: 'stellar-mainnet' };
    const onAddAndSign = jest.fn();
    const props = {
      account: mainnet,
      balanceDependencies: { ...dependencies, networkId: mainnet.networkId },
      catalog: { read, loadSource, readCachedSource },
      active: true,
      visible: true,
      invalidationRevision: 0,
      onClose: jest.fn(),
      onAddAndSign,
    };
    let root = render(() => AddAssetSheet(props));
    effects();
    root = render(() => AddAssetSheet(props));
    expect(hasText(root, 'trustlines.add.cacheRefreshing')).toBe(false);
    expect(find(root, node => node.props.asset?.code === 'Usd')?.props.selected).toBe(false);
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
    expect(readCachedSource).toHaveBeenCalledWith('stellar-mainnet', 'lobstr');
    await settle();
    root = render(() => AddAssetSheet(props));
    expect(hasText(root, 'trustlines.add.refreshFailedNotice')).toBe(true);
    expect(
      find(
        root,
        node => typeof node.type === 'function' && node.type.name === 'AssetRow' && node.props.asset?.code === 'Usd',
      ),
    ).toBeDefined();
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
    find(root, node => node.props.asset?.code === 'Usd')!.props.onPress!();
    root = render(() => AddAssetSheet(props));
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(false);
    button(root, 'trustlines.review.title').props.onPress?.();
    expect(onAddAndSign).toHaveBeenCalledWith(selected);
    expect(read).not.toHaveBeenCalled();
    find(root, node => node.props.accessibilityLabel === 'preferences.refresh')?.props.onPress?.();
    render(() => AddAssetSheet(props));
    effects();
    expect(loadSource).toHaveBeenLastCalledWith('stellar-mainnet', 'stellarexpert', expect.any(AbortSignal), true);
  });

  it('shows partial-source failure without labeling an incomplete result as fully refreshed', async () => {
    const mainnet = { ...account, networkId: 'stellar-mainnet' };
    const source = { code: 'USDC', issuer };
    const loadSource = jest.fn(async (_networkId: string, sourceId: string) => {
      if (sourceId !== 'lobstr') throw new Error('source-offline');
      return { assets: [source], fromCache: false, stale: false, refreshFailed: false };
    });
    const props = {
      account: mainnet,
      balanceDependencies: { ...dependencies, networkId: mainnet.networkId },
      catalog: { read: jest.fn(), loadSource },
      active: true,
      visible: true,
      invalidationRevision: 0,
      onClose: jest.fn(),
      onAddAndSign: jest.fn(),
    };
    render(() => AddAssetSheet(props));
    effects();
    await settle();
    const root = render(() => AddAssetSheet(props));
    expect(hasText(root, 'trustlines.add.refreshFailedNotice')).toBe(true);
    expect(hasText(root, 'trustlines.add.cachedList')).toBe(false);
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
    expect(loadSource).toHaveBeenCalledTimes(3);
  });

  it('preserves manual code case and blocks held or stale assets before Trustline review', () => {
    const onAddAndSign = jest.fn();
    const catalog = { read: jest.fn() };
    const props = {
      account,
      balanceDependencies: dependencies,
      catalog,
      active: true,
      visible: true,
      invalidationRevision: 3,
      onClose: jest.fn(),
      onAddAndSign,
    };
    const show = () => render(() => AddAssetSheet(props));
    let root = show();
    effects();
    find(
      root,
      node => node.type === TextInput && node.props.placeholder === 'trustlines.add.assetCodePlaceholder',
    )?.props.onChangeText?.('Usd');
    find(
      root,
      node => node.type === TextInput && node.props.placeholder === 'trustlines.add.issuerPlaceholder',
    )?.props.onChangeText?.(issuer);
    root = show();
    expect(button(root, 'trustlines.review.title').props.disabled).toBe(false);
    button(root, 'trustlines.review.title').props.onPress?.();
    expect(onAddAndSign).toHaveBeenCalledWith({ code: 'Usd', issuer });
    display.mockReturnValueOnce({ hasFreshInactiveSnapshot: () => false, revalidating: true, state: ready(), refresh: jest.fn() });
    const pending = button(show(), 'trustlines.add.loading');
    expect(pending.props.disabled).toBe(true);
    pending.props.onPress?.();
    expect(onAddAndSign).toHaveBeenCalledTimes(1);
    root = show();
    find(
      root,
      node => node.type === TextInput && node.props.placeholder === 'trustlines.add.assetCodePlaceholder',
    )?.props.onChangeText?.('usd');
    expect(button(show(), 'trustlines.review.title').props.disabled).toBe(true);
    display.mockReturnValue({ hasFreshInactiveSnapshot: () => false, revalidating: false, state: ready('0', true), refresh: jest.fn() });
    expect(button(show(), 'trustlines.review.title').props.disabled).toBe(true);
    expect(catalog.read).not.toHaveBeenCalled();
  });

  it('aborts manual metadata loading on dismissal and ignores late completion', async () => {
    let resolve!: (body: string) => void;
    const read = jest.fn(
      (_url: string, _signal: AbortSignal) =>
        new Promise<string>(done => {
          resolve = done;
        }),
    );
    const props = {
      account,
      balanceDependencies: dependencies,
      catalog: { read },
      active: true,
      visible: true,
      invalidationRevision: 0,
      onClose: jest.fn(),
      onAddAndSign: jest.fn(),
    };
    let root = render(() => AddAssetSheet(props));
    effects();
    find(
      root,
      node => node.type === TextInput && node.props.placeholder === 'https://example.com',
    )?.props.onChangeText?.('example.com');
    root = render(() => AddAssetSheet(props));
    button(root, 'trustlines.add.load').props.onPress?.();
    expect(read).toHaveBeenCalledTimes(1);
    render(() => AddAssetSheet({ ...props, visible: false }));
    effects();
    expect(read.mock.calls[0][1].aborted).toBe(true);
    resolve(JSON.stringify([{ code: 'BTC', issuer }]));
    await settle();
    root = render(() => AddAssetSheet({ ...props, visible: false }));
    const code = find(
      root,
      node => node.type === TextInput && node.props.placeholder === 'trustlines.add.assetCodePlaceholder',
    );
    expect(code?.props.value).toBe('');
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('sheet-to-Trustline review lifecycle', () => {
  const review = {
    operation: 'add',
    asset: { code: 'usd', issuer },
    source: account.address,
    networkId: account.networkId,
    fee: '100',
    transactionXdrBase64: 'AAAA',
    limit: '100',
  } as TrustlineReview;
  const requestedAdd = { code: 'usd', issuer };
  function props() {
    return {
      account,
      dependencies: {
        network: { id: account.networkId, networkPassphrase: 'Test SDF Network ; September 2015' },
        gateway: {},
        repository: { isWatchOnly: jest.fn(() => false) },
      } as unknown as TrustlineProductDependencies,
      balanceDependencies: dependencies,
      catalog: { read: jest.fn() },
      foreground: true,
      selectionRevision: 1,
      captureSession: (focus: () => boolean) => focus,
      invalidationRevision: 0,
      requestedAdd,
      onReviewDismiss: jest.fn(),
      onDone: jest.fn(),
    };
  }
  beforeEach(() => {
    jest.mocked(prepareTrustlineProductReview).mockReset();
    jest.mocked(submitTrustlineProductReview).mockReset();
  });

  async function prepareReview(current = props()) {
    jest.mocked(prepareTrustlineProductReview).mockResolvedValue(review);
    render(() => ManageAssetsScreen(current));
    effects();
    await settle();
    return render(() => ManageAssetsScreen(current));
  }

  function authorize(root: React.ReactNode, current: ReturnType<typeof props>, text = 'fresh test passphrase') {
    const next = find(root, node => node.type === NativeButton && node.props.label === 'trustlines.review.action.add');
    expect(next?.props.disabled).toBe(false);
    const hidden = find(root, node => node.type === PassphrasePrompt)!.props as unknown as React.ComponentProps<typeof PassphrasePrompt>;
    expect(hidden.visible).toBe(false);
    next?.props.onPress?.();
    const prompt = find(render(() => ManageAssetsScreen(current)), node => node.type === PassphrasePrompt)!.props as unknown as React.ComponentProps<typeof PassphrasePrompt>;
    expect(prompt.visible).toBe(true);
    const buffer = createTransientPassphraseBuffer();
    buffer.replace(text);
    prompt.inputRef.current = { consume: buffer.consume, clear: buffer.clear };
    prompt.onPresenceChange(true);
    return { buffer, confirm: prompt.onConfirm, cancel: prompt.onCancel };
  }

  it('blocks a direct write route for a read-only account without preparing a transaction', async () => {
    const current = props();
    jest.mocked(current.dependencies.repository.isWatchOnly).mockReturnValue(true);
    render(() => ManageAssetsScreen(current));
    effects();
    await settle();
    const root = render(() => ManageAssetsScreen(current));
    expect(root.props).toMatchObject({ message: 'trustlines.readOnly' });
    expect(prepareTrustlineProductReview).not.toHaveBeenCalled();
    expect(find(root, node => node.type === PassphrasePrompt)).toBeUndefined();
  });

  it('rejects a previously visible confirmation when the account becomes read-only', async () => {
    const current = props();
    const approval = authorize(await prepareReview(current), current);
    jest.mocked(current.dependencies.repository.isWatchOnly).mockReturnValue(true);
    approval.confirm();
    await settle();
    expect(submitTrustlineProductReview).not.toHaveBeenCalled();
    expect(render(() => ManageAssetsScreen(current)).props).toMatchObject({ message: 'trustlines.readOnly' });
  });

  it('submits once, retires old prompts on blur/refocus, and offers an explicit fresh retry', async () => {
    let resolve!: (value: TrustlineSubmissionResult) => void;
    jest.mocked(submitTrustlineProductReview).mockReturnValueOnce(new Promise(done => {
      resolve = done;
    }));
    const current = props();
    const root = await prepareReview(current);
    const oldSlide = authorize(root, current).confirm;
    oldSlide();
    oldSlide();
    expect(submitTrustlineProductReview).toHaveBeenCalledTimes(1);
    const guard = jest.mocked(submitTrustlineProductReview).mock.calls[0][5]!;
    expect(guard()).toBe(true);
    mockBlur?.();
    mockBlur = undefined;
    mockFocused = false;
    render(() => ManageAssetsScreen(current));
    effects();
    mockFocused = true;
    render(() => ManageAssetsScreen(current));
    effects();
    expect(guard()).toBe(false);
    resolve({ status: 'submitted', hash: 'old-hash', authorization: 'passphrase' });
    await settle();
    const retired = render(() => ManageAssetsScreen(current));
    expect(retired.props.loading).toBe(false);
    expect(retired.props.message).toBe('trustlines.error.reviewExpired');
    expect(retired.props.onAction).toBeDefined();
    retired.props.onAction();
    await settle();
    const fresh = render(() => ManageAssetsScreen(current));
    const newAuthorization = authorize(fresh, current);
    oldSlide();
    expect(submitTrustlineProductReview).toHaveBeenCalledTimes(1);
    jest.mocked(submitTrustlineProductReview).mockResolvedValueOnce({ status: 'watch-only' });
    newAuthorization.confirm();
    await settle();
    expect(submitTrustlineProductReview).toHaveBeenCalledTimes(2);
  });

  it('cancels without signing and ignores the cancelled prompt after a new authorization', async () => {
    const current = props();
    const first = authorize(await prepareReview(current), current);
    first.cancel();
    expect(first.buffer.hasValue()).toBe(false);
    const second = authorize(render(() => ManageAssetsScreen(current)), current);
    first.confirm();
    expect(submitTrustlineProductReview).not.toHaveBeenCalled();
    jest.mocked(submitTrustlineProductReview).mockResolvedValueOnce({ status: 'watch-only' });
    second.confirm();
    await settle();
    expect(submitTrustlineProductReview).toHaveBeenCalledTimes(1);
  });

  it('retains the original review revision through a fast A to B to A switch before rerender', async () => {
    const current = props();
    let selection: SwapCurrentSelection = {
      selectedAccountId: account.id,
      selectionRevision: 1,
      accounts: [account],
      network: current.dependencies.network,
    };
    current.captureSession = focus => captureAccountRouteSession({
      account,
      network: current.dependencies.network,
      getCurrentSelection: () => selection,
      isCurrentFocusEpoch: focus,
    });
    const root = await prepareReview(current);
    const authorization = authorize(root, current);
    selection = { ...selection, selectedAccountId: 'b', selectionRevision: 2 };
    selection = { ...selection, selectedAccountId: account.id, selectionRevision: 3 };
    authorization.confirm();
    expect(submitTrustlineProductReview).not.toHaveBeenCalled();
  });

  it('retires a native return across a short inactive/active event without a React rerender', async () => {
    let onAppState!: (state: AppStateStatus) => void;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      onAppState = listener;
      return { remove: jest.fn() };
    });
    let resolve!: (value: TrustlineSubmissionResult) => void;
    jest.mocked(submitTrustlineProductReview).mockReturnValueOnce(new Promise(done => {
      resolve = done;
    }));
    const current = props();
    const root = await prepareReview(current);
    authorize(root, current).confirm();
    const guard = jest.mocked(submitTrustlineProductReview).mock.calls[0][5]!;
    onAppState('inactive');
    onAppState('active');
    expect(guard()).toBe(false);
    resolve({ status: 'watch-only' });
    await settle();
    const retired = render(() => ManageAssetsScreen(current));
    expect(retired.props.onAction).toBeDefined();
    expect(retired.props.loading).toBe(false);
  });

  it('keeps a review current on harmless account object replacement and consumes a fresh password for retry', async () => {
    jest.mocked(submitTrustlineProductReview)
      .mockRejectedValueOnce(new Error('wrong-passphrase'))
      .mockResolvedValueOnce({ status: 'watch-only' });
    const current = props();
    const root = await prepareReview(current);
    const { buffer, confirm } = authorize(root, current, 'wrong test passphrase');
    confirm();
    await settle();
    const guard = jest.mocked(submitTrustlineProductReview).mock.calls[0][5]!;
    render(() => ManageAssetsScreen({ ...current, account: { ...account, label: 'Renamed' } }));
    effects();
    expect(guard()).toBe(true);
    confirm();
    expect(submitTrustlineProductReview).toHaveBeenCalledTimes(1);
    buffer.replace('correct fresh test passphrase');
    confirm();
    await settle();
    expect(submitTrustlineProductReview).toHaveBeenCalledTimes(2);
    buffer.replace('another test passphrase');
    confirm();
    expect(submitTrustlineProductReview).toHaveBeenCalledTimes(2);
  });
  function openAddSheet(current: Omit<ReturnType<typeof props>, 'requestedAdd'>) {
    const rendered = render(() => ManageAssetsScreen(current));
    const create = find(rendered, node =>
      node.type === NativeButton && node.props.label === 'trustlines.add.title');
    create!.props.onPress?.();
    return getAddSheet(current)!;
  }

  function getAddSheet(current: Omit<ReturnType<typeof props>, 'requestedAdd'>) {
    return find(render(() => ManageAssetsScreen(current)), node => node.type === AddAssetSheet)
      ?.props as unknown as React.ComponentProps<typeof AddAssetSheet> | undefined;
  }

  it('keeps the Add Asset sheet open on live preparation failure and retries the same asset', async () => {
    const current = { ...props(), requestedAdd: undefined };
    jest.mocked(loadBalanceSnapshot).mockResolvedValueOnce({
      status: 'active', address: account.address, balances: [], hiddenLiquidityPoolShareCount: 0,
    });
    jest.mocked(prepareTrustlineProductReview)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(review);
    render(() => ManageAssetsScreen(current));
    effects();
    await jest.mocked(loadBalanceSnapshot).mock.results.at(-1)?.value;
    openAddSheet(current).onAddAndSign(requestedAdd);
    expect(getAddSheet(current)?.signing).toBe(true);
    await settle();
    expect(getAddSheet(current)).toMatchObject({ signing: false, submitError: 'trustlines.error.timeout' });

    getAddSheet(current)!.onAddAndSign(requestedAdd);
    await settle();
    expect(getAddSheet(current)).toMatchObject({ visible: false });
    expect(prepareTrustlineProductReview).toHaveBeenCalledTimes(2);
    expect(prepareTrustlineProductReview).toHaveBeenLastCalledWith(current.dependencies, account, {
      action: 'add',
      asset: requestedAdd,
    });
  });

  it('does not revive the Add Asset review if a live result arrives after dismissing the sheet', async () => {
    const current = { ...props(), requestedAdd: undefined };
    jest.mocked(loadBalanceSnapshot).mockResolvedValueOnce({
      status: 'active', address: account.address, balances: [], hiddenLiquidityPoolShareCount: 0,
    });
    let finish!: (value: TrustlineReview) => void;
    jest.mocked(prepareTrustlineProductReview).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    render(() => ManageAssetsScreen(current));
    effects();
    await jest.mocked(loadBalanceSnapshot).mock.results.at(-1)?.value;
    openAddSheet(current).onAddAndSign(requestedAdd);
    getAddSheet(current)!.onClose();
    finish(review);
    await settle();

    const management = render(() => ManageAssetsScreen(current));
    expect(find(management, node => node.type === PassphrasePrompt)).toBeUndefined();
    expect(find(management, node => node.type === NativeButton && node.props.label === 'trustlines.add.title')).toBeDefined();
  });

  it('does not revive a dismissed preparation when the review arrives late', async () => {
    let resolve!: (value: TrustlineReview) => void;
    jest.mocked(prepareTrustlineProductReview).mockReturnValueOnce(
      new Promise(done => {
        resolve = done;
      }),
    );
    const current = props();
    const root = render(() => ManageAssetsScreen(current));
    effects();
    root.props.onBack();
    expect(current.onReviewDismiss).toHaveBeenCalledTimes(1);
    resolve(review);
    await settle();
    expect(render(() => ManageAssetsScreen(current)).type).toBe(root.type);
  });
  it('offers retry after a requested preparation fails and reaches the existing review', async () => {
    jest
      .mocked(prepareTrustlineProductReview)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(review);
    const current = props();
    const first = render(() => ManageAssetsScreen(current));
    effects();
    await settle();
    const failed = render(() => ManageAssetsScreen(current));
    expect(failed.props.onAction).toBeDefined();
    failed.props.onAction();
    await settle();
    expect(render(() => ManageAssetsScreen(current)).type).not.toBe(first.type);
    expect(prepareTrustlineProductReview).toHaveBeenLastCalledWith(current.dependencies, account, {
      action: 'add',
      asset: requestedAdd,
    });
  });
  it('invalidates preparation across backgrounding and requires a fresh retry', async () => {
    let resolve!: (value: TrustlineReview) => void;
    jest.mocked(prepareTrustlineProductReview).mockReturnValueOnce(
      new Promise(done => {
        resolve = done;
      }),
    );
    const current = props();
    const first = render(() => ManageAssetsScreen(current));
    effects();
    render(() => ManageAssetsScreen({ ...current, foreground: false }));
    effects();
    resolve(review);
    await settle();
    const resumed = render(() => ManageAssetsScreen(current));
    effects();
    expect(resumed.type).toBe(first.type);
    expect(resumed.props.onAction).toBeDefined();
  });
});

it('loads well-known TOML results without selecting one when a domain homepage fails', async () => {
  const read = jest
    .fn()
    .mockRejectedValueOnce(new Error('homepage-404'))
    .mockResolvedValueOnce(`[[CURRENCIES]]\ncode="EUR"\nissuer="${issuer}"`);
  const props = {
    account,
    balanceDependencies: dependencies,
    catalog: { read },
    active: true,
    visible: true,
    invalidationRevision: 0,
    onClose: jest.fn(),
    onAddAndSign: jest.fn(),
  };
  let root = render(() => AddAssetSheet(props));
  effects();
  find(root, node => node.type === TextInput && node.props.placeholder === 'https://example.com')?.props.onChangeText?.(
    'example.com',
  );
  root = render(() => AddAssetSheet(props));
  button(root, 'trustlines.add.load').props.onPress?.();
  await settle();
  expect(read.mock.calls.map(call => call[0])).toEqual([
    'https://example.com/',
    'https://example.com/.well-known/stellar.toml',
  ]);
  root = render(() => AddAssetSheet(props));
  const code = () => find(
    root,
    node => node.type === TextInput && node.props.placeholder === 'trustlines.add.assetCodePlaceholder',
  );
  const eur = find(root, node => node.props.asset?.code === 'EUR');
  expect(code()?.props.value).toBe('');
  expect(eur?.props.selected).toBe(false);
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
  eur!.props.onPress!();
  root = render(() => AddAssetSheet(props));
  expect(code()?.props.value).toBe('EUR');
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(false);
});

it('does not replace manually entered identity when URL results arrive', async () => {
  const sheet = () => render(() => AddAssetSheet(props));
  const otherIssuer = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
  const onAddAndSign = jest.fn();
  const read = jest.fn(async () => JSON.stringify([{ code: 'USD', issuer: otherIssuer }, { code: 'GBP', issuer }]));
  const props = {
    account, balanceDependencies: dependencies, catalog: { read }, active: true, visible: true,
    invalidationRevision: 0, onClose: jest.fn(), onAddAndSign,
  };
  const first = sheet();
  effects();
  find(first, n => n.props.accessibilityLabel === 'trustlines.add.assetCode')!.props.onChangeText!('USD');
  find(first, n => n.props.accessibilityLabel === 'trustlines.add.issuer')!.props.onChangeText!(issuer);
  find(first, n => n.props.accessibilityLabel === 'trustlines.add.domain')!.props.onChangeText!('example.com');
  button(sheet(), 'trustlines.add.load').props.onPress!();
  await settle();
  const loaded = sheet();
  expect(find(loaded, n => n.props.asset?.code === 'USD')?.props.selected).toBe(false);
  expect(find(loaded, n => n.props.accessibilityLabel === 'trustlines.add.issuer')?.props.value).toBe(issuer);
  button(loaded, 'trustlines.review.title').props.onPress!();
  expect(onAddAndSign).toHaveBeenCalledWith({ code: 'USD', issuer });
});

it('requires explicit selection and cannot submit a selection hidden by search', async () => {
  const onAddAndSign = jest.fn();
  const read = jest.fn(async () =>
    JSON.stringify([
      { code: 'BTC', issuer },
      { code: 'ETH', issuer },
    ]),
  );
  const props = {
    account: { ...account, networkId: 'stellar-mainnet' },
    balanceDependencies: { ...dependencies, networkId: 'stellar-mainnet' },
    catalog: { read },
    active: true,
    visible: true,
    invalidationRevision: 0,
    onClose: jest.fn(),
    onAddAndSign,
  };
  render(() => AddAssetSheet(props));
  effects();
  await settle();
  let root = render(() => AddAssetSheet(props));
  expect(find(root, node => node.props.asset?.code === 'BTC')?.props.selected).toBe(false);
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
  button(root, 'trustlines.review.title').props.onPress?.();
  expect(onAddAndSign).not.toHaveBeenCalled();

  find(root, node => node.props.asset?.code === 'BTC')!.props.onPress!();
  root = render(() => AddAssetSheet(props));
  expect(find(root, node => node.props.asset?.code === 'BTC')?.props.selected).toBe(true);
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(false);
  find(
    root,
    node => node.type === TextInput && node.props.placeholder === 'trustlines.add.search',
  )?.props.onChangeText?.('no-matches');
  root = render(() => AddAssetSheet(props));
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
  button(root, 'trustlines.review.title').props.onPress?.();
  expect(onAddAndSign).not.toHaveBeenCalled();
  find(
    root,
    node => node.type === TextInput && node.props.placeholder === 'trustlines.add.search',
  )?.props.onChangeText?.('ETH');
  root = render(() => AddAssetSheet(props));
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
  find(root, node => node.props.asset?.code === 'ETH')?.props.onPress?.();
  root = render(() => AddAssetSheet(props));
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(false);
  button(root, 'trustlines.review.title').props.onPress?.();
  expect(onAddAndSign).toHaveBeenCalledWith({ code: 'ETH', issuer });
});

it('keeps only the exact tapped catalog asset through refresh and never selects a replacement', async () => {
  let codes = ['BTC', 'ETH'];
  const read = jest.fn(async () => JSON.stringify(codes.map(code => ({ code, issuer }))));
  const onAddAndSign = jest.fn();
  const props = {
    account: { ...account, networkId: 'stellar-mainnet' },
    balanceDependencies: { ...dependencies, networkId: 'stellar-mainnet' },
    catalog: { read },
    active: true,
    visible: true,
    invalidationRevision: 0,
    onClose: jest.fn(),
    onAddAndSign,
  };
  const sheet = () => render(() => AddAssetSheet(props));
  const refresh = async () => {
    find(sheet(), n => n.props.accessibilityLabel === 'preferences.refresh')!.props.onPress!();
    sheet(); effects(); await settle();
    return sheet();
  };
  sheet(); effects(); await settle();
  find(sheet(), n => n.props.asset?.code === 'ETH')!.props.onPress!();
  codes = ['ETH', 'BTC'];
  let root = await refresh();
  expect(find(root, n => n.props.asset?.code === 'ETH')?.props.selected).toBe(true);
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(false);

  codes = ['BTC'];
  root = await refresh();
  expect(find(root, n => n.props.asset?.code === 'BTC')?.props.selected).toBe(false);
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
  button(root, 'trustlines.review.title').props.onPress?.();
  expect(onAddAndSign).not.toHaveBeenCalled();
});

it('reuses the public catalog across accounts without retaining a selection or forcing later reads', async () => {
  const loadSource = jest.fn(async (_network: string, _source: string, _signal: AbortSignal, _force: boolean) => ({
    assets: [{ code: 'BTC', issuer }],
    fromCache: false,
    stale: false,
    refreshFailed: false,
  }));
  const props = {
    account: { ...account, networkId: 'stellar-mainnet' },
    balanceDependencies: { ...dependencies, networkId: 'stellar-mainnet' },
    catalog: { read: jest.fn(), loadSource },
    active: true,
    visible: true,
    invalidationRevision: 0,
    onClose: jest.fn(),
    onAddAndSign: jest.fn(),
  };
  const original = props.account;
  const sheet = () => render(() => AddAssetSheet(props));
  const settleSheet = async () => { sheet(); effects(); await settle(); return sheet(); };
  const flags = () => loadSource.mock.calls.map(call => call[3]);

  let root = await settleSheet();
  const initialCalls = loadSource.mock.calls.length;
  expect(initialCalls).toBeGreaterThan(0);
  expect(flags()).toEqual(Array(initialCalls).fill(false));
  find(root, n => n.props.asset?.code === 'BTC')!.props.onPress!();
  expect(button(sheet(), 'trustlines.review.title').props.disabled).toBe(false);

  props.account = { ...original, id: 'second-account' };
  expect(button(sheet(), 'trustlines.review.title').props.disabled).toBe(true);
  await settleSheet();
  props.account = original;
  root = await settleSheet();
  expect(button(root, 'trustlines.review.title').props.disabled).toBe(true);
  expect(loadSource).toHaveBeenCalledTimes(initialCalls);

  find(root, n => n.props.accessibilityLabel === 'preferences.refresh')!.props.onPress!();
  await settleSheet();
  expect(flags().slice(initialCalls)).toEqual(Array(initialCalls).fill(true));

  props.active = false;
  await settleSheet();
  props.active = true;
  await settleSheet();
  expect(flags().slice(initialCalls * 2)).toEqual(Array(initialCalls).fill(false));
});

it('keeps the submitted catalog asset selected until preparation settles', async () => {
  const read = jest.fn(async () => JSON.stringify(['BTC', 'ETH'].map(code => ({ code, issuer }))));
  const props = {
    account: { ...account, networkId: 'stellar-mainnet' },
    balanceDependencies: { ...dependencies, networkId: 'stellar-mainnet' },
    catalog: { read }, active: true, visible: true, signing: false,
    invalidationRevision: 0, onClose: jest.fn(), onAddAndSign: jest.fn(),
  };
  const draw = () => render(() => AddAssetSheet(props));
  draw(); effects(); await settle();
  const row = (code: string) => find(draw(), node => node.props.asset?.code === code)!;
  row('BTC').props.onPress!();
  const queued = row('ETH').props.onPress!;
  button(draw(), 'trustlines.review.title').props.onPress!();
  expect(props.onAddAndSign).toHaveBeenCalledWith({ code: 'BTC', issuer });
  props.signing = true;
  expect(row('ETH').props.disabled).toBe(true);
  queued();
  row('ETH').props.onPress!();
  expect(row('BTC').props.selected).toBe(true);
  props.signing = false;
  row('ETH').props.onPress!();
  expect(row('ETH').props.selected).toBe(true);
});

it('ignores queued manual asset changes during preparation and permits editing after failure', () => {
  const props = {
    account, balanceDependencies: dependencies, catalog: { read: jest.fn() }, active: true, visible: true,
    signing: false, invalidationRevision: 0, onClose: jest.fn(), onAddAndSign: jest.fn(),
  };
  const draw = () => render(() => AddAssetSheet(props));
  const field = (key: string) => find(draw(), n => n.props.accessibilityLabel === 'trustlines.add.' + key)!;
  draw(); effects();
  const edit = field('assetCode').props.onChangeText!;
  edit('USD');
  field('issuer').props.onChangeText!(issuer);
  props.signing = true;
  expect(field('assetCode').props).toMatchObject({ editable: false });
  edit('EUR');
  field('issuer').props.onChangeText!('');
  expect(field('assetCode').props.value).toBe('USD');
  expect(field('issuer').props.value).toBe(issuer);
  props.signing = false;
  field('assetCode').props.onChangeText!('EUR');
  expect(field('assetCode').props.value).toBe('EUR');
});
