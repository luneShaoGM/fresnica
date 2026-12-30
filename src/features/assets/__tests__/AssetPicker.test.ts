import { renderBottomSheetFrame } from '@ui/components/BottomSheet/__tests__/renderBottomSheetFrame';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text } from 'react-native';
import { AppIcon } from '@ui/components/AppIcon';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { AppModal } from '@ui/components/AppModal';
import { BottomSheet } from '../../../ui/components';
import { AssetPicker } from '../AssetPicker';
import { TokenAssetIcon } from '../TokenAssetIcon';
import type { BalanceLine } from '../../../capabilities/balance/types';

const mockDomains = { enabled: false, lookup: jest.fn<string | undefined, [BalanceLine['asset']]>() };
jest.mock('../tokenIconContext', () => ({
  useTokenIconContext: () => ({
    service: { readDomain: mockDomains.lookup },
    snapshot: { enabled: mockDomains.enabled },
  }),
}));
afterEach(() => {
  mockDomains.enabled = false;
  mockDomains.lookup.mockReset();
});
jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('react', () => ({ ...jest.requireActual('react'), useState: jest.fn(), useEffect: jest.fn() }));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});
const native = { kind: 'native', code: 'XLM' } as const;
const usd = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;
const balances: readonly BalanceLine[] = [
  { asset: native, balance: '10' },
  { asset: usd, balance: '0' },
];
function find<P>(root: React.ReactNode, type: unknown, matches: (props: P) => boolean = () => true): React.ReactElement<P> {
  let match: React.ReactElement<P> | undefined;
  function visit(node: React.ReactNode) {
    if (!React.isValidElement<{ children?: React.ReactNode }>(node)) return;
    if (node.type === type && matches(node.props as P)) match = node as React.ReactElement<P>;
    React.Children.forEach(node.props.children, visit);
  }
  visit(root);
  if (!match) throw new Error('missing component');
  return match;
}
function harness(
  sourceBalances = balances,
  purpose?: 'send' | 'swap' | 'order',
  selectedAsset: BalanceLine['asset'] | null = native,
  nativeSendAvailable?: string,
  appearance?: 'interface-flow',
) {
  const slots: unknown[] = [];
  let cursor = 0;
  jest.mocked(useState).mockImplementation((initial?: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [
      slots[i],
      (value: unknown) => {
        slots[i] = value;
      },
    ] as ReturnType<typeof useState>;
  });
  const onSelect = jest.fn();
  return {
    onSelect,
    draw: (disabled = false) => {
      cursor = 0;
      return AssetPicker({
        balances: sourceBalances,
        selectedAsset: selectedAsset ?? undefined,
        label: 'Assets',
        disabled,
        onSelect,
        purpose,
        nativeSendAvailable,
        appearance,
      });
    },
  };
}
it.each([
  ['swap', false], ['send', true], ['order', true],
] as const)('scopes native-first picker ordering to Send and Orders (%s)', (purpose, nativeFirst) => {
  const supplied = [balances[1], balances[0]];
  const h = harness(supplied, purpose, native, undefined, 'interface-flow');
  find<React.ComponentProps<typeof Pressable>>(h.draw(), Pressable).props.onPress?.({} as never);
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(h.draw(), FlatList).props;
  expect(list.data).toEqual(nativeFirst ? balances : supplied);
});
it('lets an unselected quote-asset picker open with only one eligible asset', () => {
  const h = harness([balances[1]], 'order', null, undefined, 'interface-flow');
  const trigger = find<React.ComponentProps<typeof Pressable>>(h.draw(), Pressable, props => props.accessibilityLabel === 'Assets');
  expect(trigger.props.accessibilityLabel).toBe('Assets');
  expect(trigger.props.disabled).toBe(false);
  trigger.props.onPress?.({} as never);
  const opened = h.draw();
  expect(find<React.ComponentProps<typeof BottomSheet>>(opened, BottomSheet).props.visible).toBe(true);
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(opened, FlatList).props;
  const option = list.renderItem?.({ item: balances[1], index: 0, separators: {} as never }) as React.ReactElement<
    React.ComponentProps<typeof Pressable>
  >;
  expect(option.props.accessibilityState?.selected).toBe(false);
  option.props.onPress?.({} as never);
  expect(h.onSelect).toHaveBeenCalledWith(usd);
});
it('opens, searches issuer, selects the exact row and closes with cleared search', () => {
  const h = harness();
  let root = h.draw();
  find<React.ComponentProps<typeof Pressable>>(root, Pressable).props.onPress?.({} as never);
  root = h.draw();
  expect(find<React.ComponentProps<typeof BottomSheet>>(root, BottomSheet).props.visible).toBe(true);
  find<React.ComponentProps<typeof ListSearchField>>(root, ListSearchField).props.onChangeText?.('gissuer');
  root = h.draw();
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(root, FlatList).props;
  expect(list.data).toEqual([balances[1]]);
  const row = list.renderItem?.({ item: balances[1], index: 0, separators: {} as never }) as React.ReactElement<
    React.ComponentProps<typeof Pressable>
  >;
  expect(row.props.accessibilityState?.selected).toBe(false);
  row.props.onPress?.({} as never);
  expect(h.onSelect).toHaveBeenCalledWith(usd);
  root = h.draw();
  expect(find<React.ComponentProps<typeof BottomSheet>>(root, BottomSheet).props.visible).toBe(false);
  expect(find<React.ComponentProps<typeof ListSearchField>>(root, ListSearchField).props.value).toBe('');
});

it.each([
  [{}, 'unknown'],
  [{ isAuthorized: false, isAuthorizedToMaintainLiabilities: true, sellingLiabilities: '0' }, 'maintain-liabilities'],
  [{ isAuthorized: true, sellingLiabilities: '2' }, 'no-available-balance'],
] as const)('keeps restricted credit visible with an enforced Send reason: %s', (fields, reason) => {
  const credit: BalanceLine = { asset: usd, balance: '2', ...fields };
  const h = harness([balances[0], credit], 'send');
  const root = h.draw();
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(root, FlatList).props;
  expect(list.data).toContain(credit);
  const row = list.renderItem?.({ item: credit, index: 1, separators: {} as never }) as React.ReactElement<
    React.ComponentProps<typeof Pressable>
  >;
  expect(row.props.disabled).toBe(true);
  expect(row.props.accessibilityHint).toBe(`assets.availability.send.${reason}`);
  row.props.onPress?.({} as never);
  expect(h.onSelect).not.toHaveBeenCalled();
});

it('allows fully authorized credit selection even when clawback is enabled', () => {
  const credit: BalanceLine = {
    asset: usd,
    balance: '2',
    sellingLiabilities: '1.9999999',
    isAuthorized: true,
    isClawbackEnabled: true,
  };
  const h = harness([balances[0], credit], 'send');
  const root = h.draw();
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(root, FlatList).props;
  const row = list.renderItem?.({ item: credit, index: 1, separators: {} as never }) as React.ReactElement<
    React.ComponentProps<typeof Pressable>
  >;
  expect(row.props.disabled).toBe(false);
  row.props.onPress?.({} as never);
  expect(h.onSelect).toHaveBeenCalledWith(usd);
});
it('cancel preserves selection and disabling hides an open picker', () => {
  const h = harness();
  let root = h.draw();
  find<React.ComponentProps<typeof Pressable>>(root, Pressable).props.onPress?.({} as never);
  root = h.draw();
  find<React.ComponentProps<typeof BottomSheet>>(root, BottomSheet).props.onClose();
  expect(h.onSelect).not.toHaveBeenCalled();
  root = h.draw(true);
  expect(find<React.ComponentProps<typeof BottomSheet>>(root, BottomSheet).props.visible).toBe(false);
  expect(find<React.ComponentProps<typeof Pressable>>(root, Pressable).props.disabled).toBe(true);
  jest.mocked(useEffect).mock.lastCall?.[0]();
  expect(find<React.ComponentProps<typeof BottomSheet>>(h.draw(), BottomSheet).props.visible).toBe(false);
});

it.each([
  [{ sellingLiabilities: '10', isAuthorized: true }, '0.0000001'],
  [{}, 'assets.availability.unknown'],
] as const)('includes the selected credit available balance in its Send accessibility label', (fields, available) => {
  const credit: BalanceLine = { asset: usd, balance: '10.0000001', ...fields };
  const h = harness([balances[0], credit], 'send', usd);
  const button = find<React.ComponentProps<typeof Pressable>>(h.draw(), Pressable);
  expect(button.props.accessibilityLabel).toBe(
    `Assets: USD, GISSUER, assets.picker.balance: 10.0000001, assets.availability.available: ${available}`,
  );
});

it('shows exact XLM sendable availability without changing the displayed ledger balance', () => {
  const button = find<React.ComponentProps<typeof Pressable>>(
    harness(balances, 'send', native, '8.9999900').draw(),
    Pressable,
  );
  expect(button.props.accessibilityLabel).toBe(
    'Assets: XLM, assets.picker.native, assets.picker.balance: 10, assets.availability.available: 8.99999',
  );
});

it('renders the Interface Flow picker using spendable balances, exact issuers and a selected-only check', () => {
  const credit: BalanceLine = {
    asset: { kind: 'credit', code: 'USD', issuer: 'GA2KWAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFHHH7' },
    balance: '250',
    sellingLiabilities: '10',
    isAuthorized: true,
  };
  const other: BalanceLine = {
    asset: { kind: 'credit', code: 'USD', issuer: 'GA2KWAAADUAAAAAAAAAAAAAADSWQAAAAAAAAAAAAAAAAAAAAAAAFHHH7' },
    balance: '3',
  };
  const h = harness([balances[0], credit, other], 'send', native, '8.9999900', 'interface-flow');
  let root = h.draw();
  const trigger = React.Children.toArray(
    (root.props as { children: React.ReactNode }).children,
  )[0] as React.ReactElement<React.ComponentProps<typeof Pressable>>;
  expect(find<React.ComponentProps<typeof AppIcon>>(trigger, AppIcon).props.name).toBe('chevronDown');
  trigger.props.onPress?.({} as never);
  root = h.draw();
  const sheet = find<React.ComponentProps<typeof BottomSheet>>(root, BottomSheet).props;
  expect(sheet).toMatchObject({
    visible: true, variant: 'picker', closeLabel: 'common.close', title: 'Assets', pickerFooterLabel: 'common.cancel',
  });
  const modal = find<React.ComponentProps<typeof AppModal>>(renderBottomSheetFrame(sheet), AppModal);
  const close = find<React.ComponentProps<typeof Pressable>>(modal.props.swipeHeader as React.ReactElement, Pressable);
  expect(close.props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'common.close' });
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(root, FlatList).props;
  const render = (item: BalanceLine, index: number) =>
    list.renderItem?.({ item, index, separators: {} as never }) as React.ReactElement<
      React.ComponentProps<typeof Pressable>
    >;
  expect(find<React.ComponentProps<typeof AppIcon>>(render(balances[0], 0), AppIcon).props.name).toBe('check');
  const creditRow = render(credit, 1);
  expect(creditRow.props.accessibilityLabel).toContain('240');
  expect(creditRow.props.accessibilityLabel).not.toContain('250');
  expect(find<React.ComponentProps<typeof Text>>(creditRow, Text).props.children).toBe(
    'assets.availability.available: 240',
  );
  expect(() => find(creditRow, AppIcon)).toThrow('missing component');
  expect(render(other, 2).props.accessibilityLabel).toContain('assets.availability.unknown');
  expect(render(other, 2).props.disabled).toBe(true);
  find<React.ComponentProps<typeof ListSearchField>>(root, ListSearchField).props.onChangeText?.(
    credit.asset.kind === 'credit' ? credit.asset.issuer : '',
  );
  root = h.draw();
  expect(find<React.ComponentProps<typeof FlatList<BalanceLine>>>(root, FlatList).props.data).toEqual([credit]);
  creditRow.props.onPress?.({} as never);
  expect(h.onSelect).toHaveBeenCalledWith(credit.asset);
  expect(find<React.ComponentProps<typeof BottomSheet>>(h.draw(), BottomSheet).props.visible).toBe(false);
});

it('wraps a selected Send issuer when shortened addresses collide, but keeps an unambiguous abbreviation on one line', () => {
  const first = { ...usd, issuer: 'GA2KWAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFHHH7' };
  const second = { ...usd, issuer: 'GA2KWAAADUAAAAAAAAAAAAAADSWQAAAAAAAAAAAAAAAAAAAAAAAFHHH7' };
  for (const [assets, subtitle, lines] of [
    [[first, second], first.issuer, undefined],
    [[first], 'GA2K...HHH7', 1],
  ] as const) {
    const source = assets.map(asset => ({ asset, balance: '10' }));
    const root = harness(source, 'send', first, undefined, 'interface-flow').draw();
    const trigger = find<React.ComponentProps<typeof Pressable>>(root, Pressable, props =>
      props.accessibilityLabel?.startsWith('Assets: USD,') === true,
    );
    expect(trigger.props.accessibilityLabel).toContain(first.issuer);
    const detail = find<React.ComponentProps<typeof Text>>(trigger, Text, props => props.children === subtitle);
    expect(detail.props.numberOfLines).toBe(lines);
  }
});

it('shows and searches a cached Send domain but keeps colliding issuers visible and exact', () => {
  mockDomains.enabled = true;
  mockDomains.lookup.mockReturnValue('issuer.example');
  const first = { ...usd, issuer: 'GA2KWAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFHHH7' };
  const second = { ...usd, issuer: 'GA2KWAAADUAAAAAAAAAAAAAADSWQAAAAAAAAAAAAAAAAAAAAAAAFHHH7' };
  const source = [first, second].map(asset => ({ asset, balance: '10' }));
  const h = harness([...balances.slice(0, 1), ...source], 'send', first, undefined, 'interface-flow');
  const root = h.draw();
  const trigger = find<React.ComponentProps<typeof Pressable>>(root, Pressable, props =>
    props.accessibilityLabel?.startsWith('Assets: USD,') === true,
  );
  const detail = find<React.ComponentProps<typeof Text>>(trigger, Text, props =>
    props.children === 'issuer.example · ' + first.issuer,
  );
  expect(detail.props.numberOfLines).toBeUndefined();
  find<React.ComponentProps<typeof ListSearchField>>(root, ListSearchField).props.onChangeText?.('issuer.example');
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(h.draw(), FlatList).props;
  expect(list.data).toEqual(source);
  const row = list.renderItem?.({ item: source[1], index: 1, separators: {} as never });
  expect(JSON.stringify(row)).toContain('issuer.example · ' + second.issuer);
});

it('keeps the compact Swap trigger single-line while the list prefers the cached domain', () => {
  mockDomains.enabled = true;
  mockDomains.lookup.mockReturnValue('issuer.example');
  const root = harness(balances, 'swap', usd, undefined, 'interface-flow').draw();
  const trigger = React.Children.toArray(
    (root.props as { children: React.ReactNode }).children,
  )[0] as React.ReactElement<React.ComponentProps<typeof Pressable>>;
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(root, FlatList).props;
  const row = list.renderItem?.({ item: balances[1], index: 1, separators: {} as never });
  expect(JSON.stringify(trigger.props.children)).not.toContain('issuer.example');
  expect(find<React.ComponentProps<typeof Text>>(trigger, Text).props.numberOfLines).toBe(1);
  expect(JSON.stringify(row)).toContain('issuer.example');
  expect(JSON.stringify(row)).toContain('USD, issuer.example, GISSUER');
});

it('keeps same-code choices distinguishable even when the two issuers share a domain', () => {
  mockDomains.enabled = true;
  mockDomains.lookup.mockReturnValue('issuer.example');
  const other: BalanceLine = { asset: { ...usd, issuer: 'GOTHERISSUER' }, balance: '0' };
  const h = harness([...balances, other], 'swap', usd, undefined, 'interface-flow');
  const root = h.draw();
  const list = find<React.ComponentProps<typeof FlatList<BalanceLine>>>(root, FlatList).props;
  const rendered = list.renderItem?.({ item: other, index: 2, separators: {} as never }) as React.ReactElement<
    React.ComponentProps<typeof Pressable>
  >;
  expect(JSON.stringify(rendered.props.children)).toContain('issuer.example · GOTH...SUER');
  rendered.props.onPress?.({} as never);
  expect(h.onSelect).toHaveBeenCalledWith(other.asset);
});

it('keeps privacy-disabled domains out of Swap display and search', () => {
  mockDomains.lookup.mockReturnValue('issuer.example');
  const h = harness(balances, 'swap', usd, undefined, 'interface-flow');
  const root = h.draw();
  const trigger = React.Children.toArray(
    (root.props as { children: React.ReactNode }).children,
  )[0] as React.ReactElement<React.ComponentProps<typeof Pressable>>;
  expect(JSON.stringify(trigger.props.children)).not.toContain('issuer.example');
  expect(mockDomains.lookup).not.toHaveBeenCalled();
  find<React.ComponentProps<typeof ListSearchField>>(root, ListSearchField).props.onChangeText?.('issuer.example');
  expect(find<React.ComponentProps<typeof FlatList<BalanceLine>>>(h.draw(), FlatList).props.data).toEqual([]);
});


it('renders the design-sized Swap pill without shrinking the shared Send selector', () => {
  const swap = harness(balances, 'swap', usd, undefined, 'interface-flow');
  const root = swap.draw();
  const isTrigger = (props: React.ComponentProps<typeof Pressable>) => props.accessibilityLabel?.startsWith('Assets:') === true;
  const trigger = find(root, Pressable, isTrigger).props;
  const state = { pressed: false };
  expect(StyleSheet.flatten(typeof trigger.style === 'function' ? trigger.style(state) : trigger.style)).toMatchObject({
    minHeight: 44, borderRadius: 24, paddingHorizontal: 8, gap: 5, alignSelf: 'flex-end',
  });
  expect(trigger.hitSlop).toMatchObject({ top: 2, bottom: 2 });
  expect(find<React.ComponentProps<typeof TokenAssetIcon>>(React.createElement(React.Fragment, null, trigger.children as React.ReactNode), TokenAssetIcon).props.size)
    .toBe(26);
  expect(find<React.ComponentProps<typeof AppIcon>>(React.createElement(React.Fragment, null, trigger.children as React.ReactNode), AppIcon).props)
    .toMatchObject({ name: 'chevronDown', size: 14 });
  expect(trigger.accessibilityLabel).toContain(usd.issuer);
  trigger.onPress?.({} as never);
  expect(find<React.ComponentProps<typeof BottomSheet>>(swap.draw(), BottomSheet).props.visible).toBe(true);

  const send = find<React.ComponentProps<typeof Pressable>>(
    harness(balances, 'send', native, '7', 'interface-flow').draw(), Pressable, isTrigger,
  ).props;
  expect(StyleSheet.flatten(typeof send.style === 'function' ? send.style(state) : send.style)).toMatchObject({
    minHeight: 64, borderRadius: 14,
  });
});
