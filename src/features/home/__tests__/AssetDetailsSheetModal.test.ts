import { HeaderActionButton } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { BottomSheet } from '@ui/components/BottomSheet';
import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import type { BalanceAsset, BalanceLine } from '../../../capabilities/balance/types';
import type { AccountRecord } from '../../../capabilities/account/types';
import type { BalanceProductDependencies } from '../../../capabilities/balance/BalanceCacheHydration';
import { InMemoryBalanceCacheRepository } from '../../../platform/persistence/memory/InMemoryBalanceCacheRepository';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { AssetDetailsSheet } from '../AssetDetailsSheet';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null, StateView: () => null }));
jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useState: (initial: unknown) => [initial, jest.fn()],
    useRef: (initial: unknown) => ({ current: initial }),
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
  children?: React.ReactNode;
  onPress?: () => void;
  nestedScrollEnabled?: boolean;
  style?: StyleProp<TextStyle | ViewStyle>;
  accessibilityRole?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  label?: string;
  icon?: React.ReactElement<{ name?: string; size?: number }>;
  value?: string;
};
function nodes(root: React.ReactNode): React.ReactElement<NodeProps>[] {
  if (!React.isValidElement<NodeProps>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(nodes)];
}

describe('native asset sheet content', () => {
  beforeEach(() => {
    mockBalanceKind = 'ready';
    mockBalanceAsset = { kind: 'native', code: 'XLM' };
    mockBalanceFields = {};
  });
  it('keeps full issuer and Copy inside a bounded, wrapped field rather than expanding the sheet', () => {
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
    const body = React.Children.toArray(result.props.children.props.children).at(-1) as React.ReactElement;
    const renderBody = body.type as (props: unknown) => React.ReactElement;
    const content = renderBody(body.props);
    const issuerRow = nodes(content).find(
      node =>
        node.type === View &&
        React.Children.toArray(node.props.children).some(
          child =>
            React.isValidElement<{ children?: React.ReactNode }>(child) &&
            child.type === Text &&
            child.props.children === 'home.asset.issuer',
        ),
    );
    expect(StyleSheet.flatten(issuerRow?.props.style)).toMatchObject({ flexDirection: 'column', minWidth: 0 });
    const copyButton = nodes(issuerRow).find(node => node.type === HeaderActionButton);
    expect(copyButton?.props).toMatchObject({
      action: { label: 'home.asset.copyIssuer', icon: { props: { name: 'copy' } }, onPress: expect.any(Function) },
    });
    const textNodes = nodes(issuerRow).filter(node => node.type === Text);
    const fullAddress = textNodes.find(node => node.props.children === issuer);
    expect(fullAddress?.props).toMatchObject({ selectable: true });
    expect(StyleSheet.flatten(fullAddress?.props.style)).toMatchObject({ flex: 1, minWidth: 0 });
    expect(textNodes.some(node => node.props.children === 'common.copy')).toBe(false);
  });

  it.each([false, true])('renders the correct favorite action, independently of signing, selected=%s', selected => {
    const onToggle = jest.fn();
    const onClose = jest.fn();
    const view = AssetDetailsSheet({
      asset: mockBalanceAsset, account, balanceDependencies, active: true, invalidationRevision: 0,
      canSign: false, onClose, copyPublicText: jest.fn(), onSend: jest.fn(), onRemove: jest.fn(),
      favorite: { selected, onToggle, error: selected },
    });
    expect(view.props.headerActions).toMatchObject([
      { icon: selected ? 'starFilled' : 'star', label: selected ? 'home.asset.unfavorite' : 'home.asset.favorite', disabled: false },
      { icon: 'refresh', label: 'preferences.refresh' },
    ]);
    view.props.headerActions[0].onPress();
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(nodes(view).some(node => node.props.accessibilityRole === 'alert' &&
      node.props.children === 'home.asset.favoriteError')).toBe(selected);
  });

  it.each(['loading', 'error'])('keeps the shared sheet and its scrolling body during %s', kind => {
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
    expect(result.type).toBe(BottomSheet);
    expect(result.props.children.type).toBe(ScrollView);
    expect(result.props.title).toBe('home.asset.balanceTitle');
  });
  it.each([
    { kind: 'native' as const, code: 'XLM' as const },
    { kind: 'credit' as const, code: 'USDC', issuer: 'GISSUER' },
  ])('keeps one scrolling body and shared Close outside the $code content', asset => {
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
    expect(result.type).toBe(BottomSheet);
    const scroll = result.props.children;
    expect(scroll.type).toBe(ScrollView);
    expect(result.props.title).toBe(asset.kind === 'native' ? 'home.asset.balanceTitle' : asset.code);
    expect(result.props.closeLabel).toBe('common.close');
    result.props.onClose();
    expect(onClose).toHaveBeenCalledTimes(1);
    const body = React.Children.toArray(scroll.props.children).at(-1) as React.ReactElement;
    const renderBody = body.type as (props: unknown) => React.ReactElement;
    const content = nodes(renderBody(body.props));
    expect(content.some(node => node.type === ScrollView)).toBe(false);
    const icons = content.filter(node => node.type === TokenAssetIcon);
    expect(icons).toHaveLength(1);
    expect(icons[0]?.props).toMatchObject({ asset, size: 64 });
    expect(result.props.onClose).toBe(onClose);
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
    const body = React.Children.toArray(result.props.children.props.children).at(-1) as React.ReactElement;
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
    expect(h.all.some(node => node.type === Text && node.props.children === `assets.availability.send.${reason}`)).toBe(true);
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
