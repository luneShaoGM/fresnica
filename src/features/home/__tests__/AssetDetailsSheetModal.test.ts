import { HeaderActionButton } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomSheetHeader } from '@ui/components/BottomSheet';
import { SkeletonBlock } from '@ui/components/SkeletonBlock/SkeletonBlock';
import type { BalanceAsset, BalanceLine } from '../../../capabilities/balance/types';
import type { AccountRecord } from '../../../capabilities/account/types';
import type { BalanceProductDependencies } from '../../../capabilities/balance/BalanceCacheHydration';
import { InMemoryBalanceCacheRepository } from '../../../platform/persistence/memory/InMemoryBalanceCacheRepository';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { AssetDetailsSheet } from '../AssetDetailsSheet';
import { placeIssuerPopover } from '../issuerPopoverPlacement';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null, StateView: () => null }));
jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useState: (initial: unknown) => initial === null
      ? [mockIssuerPopover, (next: typeof mockIssuerPopover) => { mockIssuerPopover = next; }]
      : [typeof initial === 'number' ? mockBodyHeight : initial, jest.fn()],
    useRef: (initial: unknown) => ({ current: initial }),
    useEffect: () => undefined,
    useCallback: (callback: unknown) => callback,
    useMemo: (factory: () => unknown) => factory(),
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
let mockBodyHeight = 0;
let mockIssuerPopover: {
  issuer: string;
  placement: { bottom: number; maxHeight: number };
  copy: 'idle' | 'confirm' | 'copying' | 'copied' | 'failed';
} | null = null;
let mockBalanceKind = 'ready';
let mockBalanceAsset: BalanceAsset = { kind: 'native', code: 'XLM' };
let mockBalanceFields: Partial<BalanceLine> = {};

jest.mock('../useBalanceDisplay', () => ({
  useBalanceDisplay: () => ({
    state:
      mockBalanceKind === 'ready'
        ? {
            kind: 'ready',
            stale: false,
            refreshing: false,
            refreshFailed: false,
            snapshot: {
              status: 'active',
              address: 'GACCOUNT',
              balances: [{ asset: mockBalanceAsset, balance: '10.0000000', ...mockBalanceFields }],
              hiddenLiquidityPoolShareCount: 0,
            },
          }
        : { kind: mockBalanceKind, message: 'fixture read error' },
    refresh: jest.fn(),
  }),
}));
jest.mock('../useNativeBalanceBreakdown', () => ({
  useNativeBalanceBreakdown: () => undefined,
  matchingNativeBalance: () => undefined,
}));

const account: AccountRecord = {
  id: 'account-a',
  address: 'GACCOUNT',
  networkId: 'stellar-mainnet',
  identityKind: 'classic',
  label: 'Account A',
  sortOrder: 0,
  hidden: false,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const balanceDependencies: BalanceProductDependencies = {
  networkId: account.networkId,
  gateway: { loadAccountBalances: jest.fn() },
  cache: new InMemoryBalanceCacheRepository(),
  now: () => new Date(0),
};

type NodeProps = {
  accessibilityLabel?: string;
  action?: React.ComponentProps<typeof HeaderActionButton>['action'];
  selectable?: boolean;
  children?: React.ReactNode;
  onPress?: () => void;
  nestedScrollEnabled?: boolean;
  style?: StyleProp<TextStyle | ViewStyle>;
  accessibilityRole?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  label?: string;
  variant?: string;
  value?: string;
};
function nodes(root: React.ReactNode): React.ReactElement<NodeProps>[] {
  if (!React.isValidElement<NodeProps>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(nodes)];
}

function closeControl(root: React.ReactNode) {
  const chrome = nodes(root).find(node => node.type === BottomSheetHeader);
  if (!chrome) return undefined;
  return nodes(BottomSheetHeader(chrome.props as React.ComponentProps<typeof BottomSheetHeader>)).find(
    node => node.type === Pressable && node.props.accessibilityLabel === 'common.close',
  );
}

describe('native asset sheet content', () => {
  beforeEach(() => {
    mockBalanceKind = 'ready';
    mockIssuerPopover = null;
    mockBalanceAsset = { kind: 'native', code: 'XLM' };
    mockBalanceFields = {};
  });
  it.each(['android', 'ios'] as const)('keeps short content scroll handoff available on %s', os => {
    const originalOS = Platform.OS;
    try {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
      mockBodyHeight = 480;
      const result = AssetDetailsSheet({
        asset: { kind: 'credit', code: 'USDC', issuer: 'GISSUER' },
        account,
        balanceDependencies,
        active: true,
        invalidationRevision: 0,
        canSign: false,
        onClose: jest.fn(),
        copyPublicText: jest.fn(async () => undefined),
        onSend: jest.fn(),
        onRemove: jest.fn(),
      });
      const close = closeControl(result);
      expect(close).toBeDefined();
      expect(close?.props.onPress).toBe(result.props.onAccessibilityEscape);
      const scroll = result.props.children;
      expect(StyleSheet.flatten(scroll.props.contentContainerStyle).minHeight).toBe(os === 'android' ? 481 : undefined);
      expect(typeof scroll.props.onLayout).toBe(os === 'android' ? 'function' : 'undefined');
    } finally {
      mockBodyHeight = 0;
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
    }
  });
  it('announces the exact favorite state on the native sheet header', () => {
    const onToggle = jest.fn();
    const view = AssetDetailsSheet({
      asset: mockBalanceAsset, account, balanceDependencies, active: true, invalidationRevision: 0,
      canSign: false, onClose: jest.fn(), copyPublicText: jest.fn(), onSend: jest.fn(), onRemove: jest.fn(),
      favorite: { selected: true, onToggle },
    });
    const shared = nodes(view).find(node => node.type === BottomSheetHeader);
    expect(shared).toBeDefined();
    const chrome = BottomSheetHeader(shared!.props as React.ComponentProps<typeof BottomSheetHeader>);
    const favorite = nodes(chrome).find(node =>
      node.type === Pressable && node.props.accessibilityLabel === 'home.asset.unfavorite',
    );
    expect(favorite?.props).toMatchObject({ accessibilityState: { selected: true, disabled: false } });
    favorite?.props.onPress?.();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('shows only the 4+4 issuer preview until the address is opened', () => {
    const issuer = 'G' + 'A'.repeat(55);
    const asset: BalanceAsset = { kind: 'credit', code: 'USDC', issuer };
    mockBalanceAsset = asset;
    const result = AssetDetailsSheet({
      asset,
      account,
      balanceDependencies,
      active: true,
      invalidationRevision: 0,
      canSign: false,
      onClose: jest.fn(),
      copyPublicText: jest.fn(async () => undefined),
      onSend: jest.fn(),
      onRemove: jest.fn(),
    });
    const inset = React.Children.toArray(result.props.children.props.children).at(-1) as React.ReactElement<{ children: React.ReactNode }>;
    const body = React.Children.toArray(inset.props.children).at(-1) as React.ReactElement;
    const renderBody = body.type as (props: unknown) => React.ReactElement;
    const content = renderBody(body.props);
    const issuerRow = nodes(content).find(node => node.type === Pressable &&
      node.props.accessibilityLabel === 'home.asset.issuer: GAAA...AAAA');
    expect(issuerRow?.props.onPress).toBeDefined();
    expect(StyleSheet.flatten(issuerRow?.props.style)).toMatchObject({ flexDirection: 'row', minWidth: 0 });
    expect(nodes(content).some(node => node.type === HeaderActionButton)).toBe(false);
    expect(nodes(content).some(node => node.type === Text && node.props.children === issuer)).toBe(false);
    expect(nodes(issuerRow).some(node => node.type === Text && node.props.children === 'GAAA...AAAA')).toBe(true);
  });

  it('opens a wrapping exact address, keeps explicit copy confirmation, and dismisses on outside press', async () => {
    const issuer = 'G' + 'A'.repeat(55);
    const asset: BalanceAsset = { kind: 'credit', code: 'USDC', issuer };
    const copyPublicText = jest.fn(async () => undefined);
    mockBalanceAsset = asset;
    mockIssuerPopover = { issuer, placement: { bottom: 396, maxHeight: 206 }, copy: 'idle' };
    const draw = () => AssetDetailsSheet({
      asset, account, balanceDependencies, active: true, invalidationRevision: 0, canSign: true,
      onClose: jest.fn(), copyPublicText, onSend: jest.fn(), onRemove: jest.fn(),
    });
    const root = draw();
    expect(React.Children.toArray(root.props.children)[0]).toMatchObject({ type: ScrollView });
    const full = nodes(root).find(node => node.type === Text && node.props.children === issuer);
    expect(full?.props.selectable).toBe(true);
    expect(StyleSheet.flatten(full?.props.style)).toMatchObject({ flex: 1, minWidth: 0 });
    const copy = (view: React.ReactNode) => nodes(view).find(node =>
      node.type === HeaderActionButton && node.props.action?.label === 'home.asset.copyIssuer');
    copy(root)?.props.action?.onPress();
    copy(root)?.props.action?.onPress();
    expect(copyPublicText).not.toHaveBeenCalled();
    const confirm = draw();
    expect(nodes(confirm).some(node => node.type === Text && node.props.children === 'home.asset.copyIssuerWarning')).toBe(false);
    const confirmCopy = nodes(confirm).find(node => node.type === Pressable &&
      node.props.accessibilityLabel === 'home.asset.confirmCopyIssuer');
    expect(confirmCopy?.props.accessibilityHint).toBe('home.asset.copyIssuerWarning');
    expect(confirmCopy?.props.onPress).toBeDefined();
    confirmCopy?.props.onPress?.();
    confirmCopy?.props.onPress?.();
    await Promise.resolve();
    expect(copyPublicText).toHaveBeenCalledTimes(1);
    expect(copyPublicText).toHaveBeenCalledWith(issuer);
    const copied = nodes(draw()).find(node => node.props.action?.label === 'common.copied');
    expect(copied).toBeDefined();
    copied?.props.action?.onPress();
    expect(copyPublicText).toHaveBeenCalledTimes(1);
    expect(mockIssuerPopover?.copy).toBe('confirm');
    const backdrop = nodes(draw()).find(node => node.type === Pressable && node.props.accessibilityLabel === 'common.close');
    expect(backdrop?.props.onPress).toBeDefined();
    backdrop?.props.onPress?.();
    expect(mockIssuerPopover).toBeNull();
  });

  it('shows copy failure, permits retry and ignores old confirmations after dismissal', async () => {
    const issuer = 'G' + 'B'.repeat(55);
    const asset: BalanceAsset = { kind: 'credit', code: 'USD', issuer };
    mockBalanceAsset = asset;
    const popover = { issuer, placement: { bottom: 396, maxHeight: 206 }, copy: 'confirm' } as const;
    mockIssuerPopover = popover;
    const copyPublicText = jest.fn(async () => undefined).mockRejectedValueOnce(new Error('clipboard'));
    const draw = () => AssetDetailsSheet({
      asset, account, balanceDependencies, active: true, invalidationRevision: 0, canSign: true,
      onClose: jest.fn(), copyPublicText, onSend: jest.fn(), onRemove: jest.fn(),
    });
    const press = (view: React.ReactNode, label: string) =>
      nodes(view).find(node => node.props.accessibilityLabel === label)!.props.onPress!();
    const label = 'home.asset.confirmCopyIssuer';
    const old = draw();
    press(old, 'common.close');
    mockIssuerPopover = { ...popover };
    press(old, label);
    expect(copyPublicText).not.toHaveBeenCalled();
    press(draw(), label);
    await Promise.resolve();
    const failed = draw();
    expect(nodes(failed).some(node => node.props.children === 'accounts.copy.error')).toBe(true);
    press(failed, label);
    await Promise.resolve();
    expect(copyPublicText).toHaveBeenCalledTimes(2);
    expect(nodes(draw()).some(node => node.props.action?.label === 'common.copied')).toBe(true);
    expect(nodes(draw()).some(node => node.props.children === 'accounts.copy.error')).toBe(false);
  });

  it('places the issuer card above the selected row without changing the native scroll view', () => {
    expect(placeIssuerPopover(360, 610, 220, 44)).toEqual({ bottom: 396, maxHeight: 206 });
    expect(placeIssuerPopover(360, 610, 36, 44)).toEqual({ top: 86, maxHeight: 516 });
    expect(placeIssuerPopover(360, 610, -50, 44)).toBeUndefined();
    expect(placeIssuerPopover(360, 100, 30, 44)).toBeUndefined();
  });

  it.each(['loading', 'error'])('retains the first-descendant native scroll container during %s', kind => {
    mockBalanceKind = kind;
    const result = AssetDetailsSheet({
      asset: { kind: 'native', code: 'XLM' },
      account,
      balanceDependencies,
      active: true,
      invalidationRevision: 0,
      canSign: false,
      onClose: jest.fn(),
      copyPublicText: jest.fn(async () => undefined),
      onSend: jest.fn(),
      onRemove: jest.fn(),
    });
    expect(result.type).toBe(SafeAreaView);
    expect(result.props.children.type).toBe(ScrollView);
    expect(result.props.children.props.nestedScrollEnabled).toBe(true);
    if (kind === 'loading') {
      const all = nodes(result);
      expect(all.filter(node => node.props.accessibilityRole === 'progressbar')).toHaveLength(1);
      const placeholder = all.find(node => node.type === SkeletonBlock);
      expect(StyleSheet.flatten(placeholder?.props.style)).toMatchObject({ width: 64, height: 64 });
      expect(all.find(node => node.props.accessibilityRole === 'progressbar')?.props.accessibilityLabel)
        .toBe('home.asset.loading');
      expect(all.some(node => node.type === Text && node.props.children === 'home.asset.loading')).toBe(true);
      expect(nodes(result).some(node => node.type === TokenAssetIcon)).toBe(false);
    }
  });
  it.each([
    { kind: 'native' as const, code: 'XLM' as const },
    { kind: 'credit' as const, code: 'USDC', issuer: 'GISSUER' },
  ])('keeps one nested ScrollView mounted around the $code content and Close control', asset => {
    mockBalanceAsset = asset;
    const onClose = jest.fn();
    const result = AssetDetailsSheet({
      asset,
      account,
      balanceDependencies,
      active: true,
      invalidationRevision: 0,
      canSign: false,
      onClose,
      copyPublicText: jest.fn(async () => undefined),
      onSend: jest.fn(),
      onRemove: jest.fn(),
    });
    expect(result.type).toBe(SafeAreaView);
    const scroll = result.props.children;
    expect(scroll.type).toBe(ScrollView);
    expect(scroll.props.nestedScrollEnabled).toBe(true);
    expect(scroll.props.stickyHeaderIndices).toEqual([0]);
    const header = React.Children.toArray(scroll.props.children)[0];
    const close = closeControl(header);
    expect(close).toBeDefined();
    close?.props.onPress?.();
    expect(onClose).toHaveBeenCalledTimes(1);
    const body = React.Children.toArray(scroll.props.children).at(-1) as React.ReactElement<{ style: StyleProp<ViewStyle>; children: React.ReactNode }>;
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingHorizontal).toBeUndefined();
    expect(StyleSheet.flatten(body.props.style)).toMatchObject({ paddingHorizontal: 16 });
    const details = React.Children.toArray(body.props.children).at(-1) as React.ReactElement;
    const renderBody = details.type as (props: unknown) => React.ReactElement;
    const content = nodes(renderBody(details.props));
    expect(content.some(node => node.type === ScrollView)).toBe(false);
    const icons = content.filter(node => node.type === TokenAssetIcon);
    expect(icons).toHaveLength(1);
    expect(icons[0]?.props).toMatchObject({ asset, size: 64 });
    const iconParent = content.find(node => React.Children.toArray(node.props.children)
      .some(child => React.isValidElement(child) && child.type === TokenAssetIcon));
    expect(StyleSheet.flatten(iconParent?.props.style)).toMatchObject({ alignItems: 'center' });
    for (const key of ['borderRadius', 'overflow', 'backgroundColor']) {
      expect(StyleSheet.flatten(iconParent?.props.style)).not.toHaveProperty(key);
    }
    expect(result.props.onAccessibilityEscape).toBe(onClose);
  });
});

describe('credit asset availability', () => {
  function renderCredit(fields: Partial<BalanceLine> = {}) {
    mockBalanceKind = 'ready';
    const asset = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;
    mockBalanceAsset = asset;
    mockBalanceFields = fields;
    const onSend = jest.fn();
    const onRemove = jest.fn();
    const result = AssetDetailsSheet({
      asset, account, balanceDependencies, active: true, invalidationRevision: 0,
      canSign: true, onClose: jest.fn(), copyPublicText: jest.fn(async () => undefined), onSend, onRemove,
    });
    const inset = React.Children.toArray(result.props.children.props.children).at(-1) as React.ReactElement<{ children: React.ReactNode }>;
    const body = React.Children.toArray(inset.props.children).at(-1) as React.ReactElement;
    const renderBody = body.type as (props: unknown) => React.ReactElement;
    const all = nodes(renderBody(body.props));
    const action = (key: string) => all.find(node => node.type === Pressable &&
      nodes(node).some(child => child.type === Text && child.props.children === key));
    const value = (label: string) => all.find(node => node.props.label === label)?.props.value;
    return { all, action, value, onSend, onRemove, asset };
  }

  it('shows exact available/capacity, authorization and independent clawback information', () => {
    const h = renderCredit({
      balance: '10.0000001', limit: '20', buyingLiabilities: '3', sellingLiabilities: '2',
      isAuthorized: true, isAuthorizedToMaintainLiabilities: false, isClawbackEnabled: true,
    });
    expect(h.value('assets.availability.available')).toBe('8.0000001');
    expect(h.value('assets.availability.receivingCapacity')).toBe('6.9999999');
    expect(h.value('assets.availability.buyingLiabilities')).toBe('3.0000000');
    expect(h.value('assets.availability.sellingLiabilities')).toBe('2.0000000');
    const amountOrder = h.all
      .filter(node => typeof node.props.label === 'string')
      .map(node => node.props.label);
    expect(amountOrder.slice(0, 5)).toEqual([
      'assets.availability.available',
      'assets.availability.sellingLiabilities',
      'assets.availability.buyingLiabilities',
      'home.asset.limit',
      'assets.availability.receivingCapacity',
    ]);
    expect(h.value('assets.availability.authorization')).toBe('assets.availability.authorization.authorized');
    expect(h.value('assets.availability.clawback')).toBe('assets.availability.enabled');
    expect(h.action('home.asset.send')?.props.disabled).toBe(false);
    expect(StyleSheet.flatten(h.action('home.asset.send')?.props.style)).toMatchObject({ borderRadius: 12, minHeight: 48 });
    expect(StyleSheet.flatten(h.action('home.asset.remove')?.props.style)).toMatchObject({ borderRadius: 12, minHeight: 44 });
    h.action('home.asset.send')?.props.onPress?.();
    expect(h.onSend).toHaveBeenCalledWith(h.asset);
  });

  it.each([
    [{}, 'unknown'],
    [{ isAuthorized: false, isAuthorizedToMaintainLiabilities: true, sellingLiabilities: '0' }, 'maintain-liabilities'],
    [{ isAuthorized: false, sellingLiabilities: '0' }, 'unauthorized'],
    [{ isAuthorized: true, sellingLiabilities: '10' }, 'no-available-balance'],
  ] as const)('explains and enforces disabled send for %s', (fields, reason) => {
    const h = renderCredit(fields);
    const send = h.action('home.asset.send');
    expect(send?.props.disabled).toBe(true);
    expect(send?.props.accessibilityHint).toBe(`assets.availability.send.${reason}`);
    expect(h.all.some(node => node.type === Text && node.props.children === `assets.availability.send.${reason}`)).toBe(false);
    send?.props.onPress?.();
    expect(h.onSend).not.toHaveBeenCalled();
    if (reason === 'unknown') {
      expect(h.value('assets.availability.available')).toBe('assets.availability.unknown');
      expect(h.value('assets.availability.buyingLiabilities')).toBe('assets.availability.unknown');
      expect(h.value('assets.availability.clawback')).toBe('assets.availability.unknown');
    }
  });

  it.each([
    [{ balance: '0' }, 'unknown'],
    [{ balance: '0', buyingLiabilities: '0.0000001', sellingLiabilities: '0' }, 'liabilities'],
    [{ balance: '1', buyingLiabilities: '0', sellingLiabilities: '0' }, 'balance-not-zero'],
  ] as const)('explains and enforces disabled removal for %s', (fields, reason) => {
    const h = renderCredit(fields);
    const remove = h.action('home.asset.remove');
    expect(remove?.props.disabled).toBe(true);
    expect(remove?.props.accessibilityHint).toBe(`assets.availability.remove.${reason}`);
    expect(h.all.some(node => node.type === Text && node.props.children === `assets.availability.remove.${reason}`)).toBe(false);
    remove?.props.onPress?.();
    expect(h.onRemove).not.toHaveBeenCalled();
  });

  it('allows removal of a known empty line even when ordinary transfers are not authorized', () => {
    const h = renderCredit({ balance: '0', buyingLiabilities: '0', sellingLiabilities: '0', isAuthorized: false });
    expect(h.action('home.asset.remove')?.props.disabled).toBe(false);
    h.action('home.asset.remove')?.props.onPress?.();
    expect(h.onRemove).toHaveBeenCalledWith(h.asset);
  });
});
