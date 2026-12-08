import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../AppIcon';
import { defaultTheme } from '../../../theme';
import {
  compactReviewValue,
  findReviewValueCollisions,
  hasReviewValueCollision,
  ReviewDetails,
  ReviewPublicValue,
  ReviewRows,
  reviewNetworkLabel,
} from '../ReviewDetails';

let mockExpanded = false;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: () => [
    mockExpanded,
    (next: boolean | ((previous: boolean) => boolean)) => {
      mockExpanded = typeof next === 'function' ? next(mockExpanded) : next;
    },
  ],
}));
jest.mock('../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('../../../theme', () => {
  const actual = jest.requireActual('../../../theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});

type Props = {
  children?: React.ReactNode;
  selectable?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: { expanded?: boolean };
  onPress?: () => void;
};
function flatten(node: React.ReactNode): React.ReactElement<Props>[] {
  if (!React.isValidElement<Props>(node)) return [];
  return [node, ...React.Children.toArray(node.props.children).flatMap(flatten)];
}
const address = 'G' + 'A'.repeat(55);
const short = 'GAAA...AAAA';

beforeEach(() => {
  mockExpanded = false;
});

it('compacts only public identifiers and retains amounts and codes', () => {
  expect(compactReviewValue('USD · ' + address + ' / 0.1234567')).toBe('USD · ' + short + ' / 0.1234567');
  expect(compactReviewValue('C' + 'B'.repeat(55))).toBe('CBBB...BBBB');
  expect(compactReviewValue('a'.repeat(64))).toBe('aaaaaa...aaaaaa');
  expect(compactReviewValue('M' + 'B'.repeat(68))).toBe('MBBB...BBBB');
  expect(compactReviewValue('XLM / 0.1234567')).toBe('XLM / 0.1234567');
  expect(reviewNetworkLabel('stellar-mainnet')).toBe('Mainnet');
  expect(reviewNetworkLabel('stellar-testnet')).toBe('Testnet');
});

it('never conflates identifiers with the same abbreviated display', () => {
  const other = 'GAAA' + 'B'.repeat(48) + 'AAAA';
  const pair = address + ' / ' + other;
  expect(compactReviewValue(pair)).toBe(pair);
  const collisions = findReviewValueCollisions([address, 'EUR · ' + other, address]);
  expect([...collisions]).toEqual([address, other]);
  expect(hasReviewValueCollision('different asset · ' + address, collisions)).toBe(true);
  expect(hasReviewValueCollision('G' + 'D'.repeat(55), collisions)).toBe(false);
  expect(findReviewValueCollisions([address, 'USD · ' + address]).size).toBe(0);
  const full = flatten(ReviewPublicValue({ value: address, forceFull: true }));
  expect(full.some(node => node.type === Text && node.props.selectable && node.props.children === address)).toBe(true);
});

it('reveals the exact selectable full value and collapses without changing it', () => {
  const collapsed = flatten(ReviewPublicValue({ value: address }));
  const toggle = collapsed.find(node => node.type === Pressable)!;
  expect(toggle.props.accessibilityLabel).toBe(address);
  expect(toggle.props.accessibilityState?.expanded).toBe(false);
  expect(collapsed.some(node => node.type === Text && node.props.children === short)).toBe(true);
  expect(collapsed.some(node => node.type === Text && node.props.children === address)).toBe(false);
  toggle.props.onPress?.();
  const expanded = flatten(ReviewPublicValue({ value: address }));
  expect(expanded.some(node => node.type === Text && node.props.selectable && node.props.children === address)).toBe(
    true,
  );
  const close = expanded.find(node => node.type === Pressable)!;
  expect(close.props.accessibilityState?.expanded).toBe(true);
  close.props.onPress?.();
  expect(
    flatten(ReviewPublicValue({ value: address })).some(node => node.type === Text && node.props.children === address),
  ).toBe(false);
});

it('keeps technical details out of the default tree but reveals all children on request', () => {
  const content = React.createElement(Text, {}, 'exact ledger value');
  const initial = flatten(ReviewDetails({ children: content }));
  expect(initial.some(node => node.props.children === 'exact ledger value')).toBe(false);
  initial.find(node => node.type === Pressable)?.props.onPress?.();
  const expanded = flatten(ReviewDetails({ children: content }));
  expect(expanded.some(node => node.props.children === 'exact ledger value')).toBe(true);
});

it('places exact expanded content in its own bordered card below the disclosure button', () => {
  const draw = () =>
    ReviewDetails({
      appearance: 'card',
      children: React.createElement(Text, {}, 'detail evidence'),
    });
  const card = draw();
  expect(card.type).toBe(View);
  const collapsed = flatten(card);
  expect(collapsed.some(node => node.props.children === 'detail evidence')).toBe(false);
  expect(collapsed).toContainEqual(
    expect.objectContaining({ type: AppIcon, props: expect.objectContaining({ name: 'chevronDown' }) }),
  );
  collapsed.find(node => node.type === Pressable)?.props.onPress?.();
  const opened = draw();
  const content = React.Children.toArray(opened.props.children)[1] as React.ReactElement<
    React.ComponentProps<typeof View>
  >;
  expect(StyleSheet.flatten(content.props.style)).toMatchObject({
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: defaultTheme.colors.surface,
    borderRadius: defaultTheme.radii.md,
  });
  const expanded = flatten(opened);
  expect(expanded.some(node => node.props.children === 'detail evidence')).toBe(true);
  expect(expanded).toContainEqual(
    expect.objectContaining({ type: AppIcon, props: expect.objectContaining({ name: 'chevronUp' }) }),
  );
});

it('shows the cached domain first without hiding the exact selectable issuer or relaxing collisions', () => {
  const draw = () => flatten(ReviewPublicValue({ value: address, summaryLabel: 'circle.com' }));
  const collapsed = draw();
  expect(collapsed.some(node => node.type === Text && node.props.children === 'circle.com')).toBe(true);
  const toggle = collapsed.find(node => node.type === Pressable)!;
  expect(toggle.props.accessibilityLabel).toBe('circle.com, ' + address);
  toggle.props.onPress?.();
  expect(draw().some(node => node.type === Text && node.props.selectable && node.props.children === address)).toBe(
    true,
  );
  const forced = flatten(ReviewPublicValue({ value: address, summaryLabel: 'circle.com', forceFull: true }));
  expect(forced.some(node => node.type === Text && node.props.children === address)).toBe(true);
});

it('renders always-visible review details without making the heading a toggle', () => {
  const card = ReviewDetails({
    appearance: 'card',
    alwaysOpen: true,
    children: React.createElement(Text, {}, 'exact account'),
  });
  const tree = flatten(card);
  expect(tree.some(node => node.type === Pressable)).toBe(false);
  expect(tree.some(node => node.type === Text && node.props.children === 'exact account')).toBe(true);
});

it('draws a shared divider between real rows, but not before the first row', () => {
  const row = React.createElement(Text, {}, 'one');
  const details = ReviewRows({ children: [row, null, React.createElement(Text, {}, 'two')] });
  const wrappers = React.Children.toArray(details.props.children) as React.ReactElement<
    React.ComponentProps<typeof View>
  >[];
  expect(wrappers).toHaveLength(2);
  expect(StyleSheet.flatten(wrappers[0].props.style)?.borderTopWidth).toBeUndefined();
  expect(StyleSheet.flatten(wrappers[1].props.style)).toMatchObject({
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: defaultTheme.colors.separatorSubtle,
  });
});
