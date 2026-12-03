import React from 'react';
import { Pressable, Text } from 'react-native';
import { compactReviewValue, findReviewValueCollisions, hasReviewValueCollision, ReviewDetails, ReviewPublicValue, reviewNetworkLabel } from '../ReviewDetails';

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
