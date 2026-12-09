import { SkeletonBlock } from '@ui/components/SkeletonBlock/SkeletonBlock';
import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { createAppearanceTheme } from '@ui/theme/appearanceTheme';
import type { AppTheme } from '@ui/theme';
import { SendFormSkeleton } from '../SendFormSkeleton';
import { NativeStateView } from '@ui/components/NativeStateView';

import { SendEntryStatus } from '../SendEntryStatus';

let mockTheme: AppTheme | undefined;
afterEach(() => { mockTheme = undefined; });

jest.mock('@fresnica/ui-native', () => ({ Button: () => null, StateView: () => null }));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useAppTheme: () => mockTheme ?? actual.defaultTheme,
    useThemedStyles: (factory: (theme: AppTheme) => unknown) => factory(mockTheme ?? actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => ({
  useLocalization: () => ({ t: (key: string) => key }),
}));

type NodeProps = Readonly<{
  children?: React.ReactNode;
  accessibilityRole?: string;
  accessibilityLabel?: string;
  importantForAccessibility?: string;
  title?: string;
  description?: string;
  tone?: string;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}>;

function elements(node: React.ReactNode): React.ReactElement<NodeProps>[] {
  const values: React.ReactElement<NodeProps>[] = [];
  const walk = (candidate: React.ReactNode) => {
    if (!React.isValidElement<NodeProps>(candidate)) return;
    values.push(candidate);
    React.Children.forEach(candidate.props.children, walk);
  };
  walk(node);
  return values;
}

describe('Send entry status', () => {
  it('mirrors the details step with one busy announcement and a non-interactive fixed footer', () => {
    const shell = SendEntryStatus({ state: { kind: 'loading' } });
    expect(shell.type).toBe(SendFormSkeleton);
    const tree = SendFormSkeleton({});
    const content = elements(tree);
    const [body, footer] = tree.props.children;
    expect(body.type).toBe(ScrollView);
    expect(footer.type).toBe(View);
    expect(footer.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(content.filter(node => node.type === SkeletonBlock)).toHaveLength(9);
    const status = content.filter(node => node.props.accessibilityRole === 'progressbar');
    expect(status).toHaveLength(1);
    expect(status[0]?.props).toMatchObject({
      accessible: true, accessibilityState: { busy: true }, accessibilityLabel: 'send.loading.balances',
    });
    expect(elements(status[0])[1]?.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(content.filter(node => node.type === Text).map(node => node.props.children)).toEqual([
      'send.form.asset', 'send.form.amount', 'send.form.amountHint',
    ]);
    expect(content.some(node => node.type === Pressable || node.type === TextInput)).toBe(false);
  });

  it.each([false, true])('uses a visible shared fill on cards and the footer (dark=%s)', dark => {
    const theme = createAppearanceTheme(dark);
    mockTheme = theme;
    const blocks = elements(SendFormSkeleton({})).filter(node => node.type === SkeletonBlock);
    expect(blocks).toHaveLength(9);
    for (const block of blocks) {
      const placeholder = SkeletonBlock({ style: block.props.style });
      const fill = StyleSheet.flatten(placeholder.props.style)?.backgroundColor;
      expect(fill).toBe(theme.colors.border);
      expect(fill).not.toBe(theme.colors.surface);
      expect(fill).not.toBe(theme.colors.background);
    }
  });

  it('keeps the actual payer control and recovery message outside decorative placeholders', () => {
    const payerPicker = React.createElement(Pressable, { onPress: jest.fn() });
    const shell = SendEntryStatus({ state: { kind: 'loading' }, payerPicker, recoveryError: 'Retry failed' });
    const tree = SendFormSkeleton(shell.props);
    const content = elements(tree);
    const status = content.find(node => node.props.accessibilityRole === 'progressbar');
    const payerIndex = content.findIndex(node => Object.is(node, payerPicker));
    expect(payerIndex).toBeGreaterThan(0);
    expect(payerIndex).toBeLessThan(content.findIndex(node => node === status));
    expect(shell.props.children.props.children).toBe('Retry failed');
    expect(content).toContain(shell.props.children);
    expect(elements(status)).not.toContain(payerPicker);
  });

  it.each([
    ['Account not activated', 'This Stellar account must exist on Testnet before it can send a payment.'],
    ['Send unavailable', 'Classic payment Send is not applied to contract accounts.'],
    ['No assets available', 'No displayable balance is available for this account.'],
    ['request.deepLink.blocked.title', 'send.request.assetUnavailable'],
    ['Unable to load account balances', 'Public balance request failed.'],
  ])('keeps the original blocked title and explanation for %s', (title, message) => {
    const content = elements(SendEntryStatus({ state: { kind: 'blocked', title, description: message } }));
    expect(content.filter(node => node.type === ActivityIndicator)).toHaveLength(0);
    expect(content.some(node => node.type === SendFormSkeleton)).toBe(false);
    const presentation = content.filter(node => node.type === NativeStateView);
    expect(presentation).toHaveLength(1);
    expect(presentation[0]?.props).toMatchObject({ title, description: message, tone: 'error' });
    expect(presentation[0]?.props.action).toBeUndefined();
  });
});

it('renders the recheck action only when the failed read provides one', () => {
  const onRetry = jest.fn();
  const content = elements(SendEntryStatus({
    state: { kind: 'blocked', title: 'Unable to load balances', description: 'Timed out' },
    onRetry,
  }));
  const action = content.find(node => node.type === NativeStateView)?.props.action;
  expect(React.isValidElement(action)).toBe(true);
  const button = action as React.ReactElement<{ label: string; onPress: () => void }>;
  expect(button.props.label).toBe('send.step.recheckBalance');
  button.props.onPress();
  expect(onRetry).toHaveBeenCalledTimes(1);
});
