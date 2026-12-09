import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../AppIcon';
import { defaultTheme } from '@ui/theme';
import { CenteredPageHeader, HeaderActionButton } from '../CenteredPageHeader';
import { createStyles } from '../styles';

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

it('reserves equal slots around a flexible title and keeps localized Back accessible', () => {
  const back = jest.fn();
  const action = jest.fn();
  const root = CenteredPageHeader({
    title: 'A very long localized security settings heading',
    backLabel: '返回上一页',
    onBack: back,
    action: { label: 'Cancel', onPress: action, disabled: true },
  });
  expect(root.type).toBe(View);
  const [left, title, right] = React.Children.toArray(root.props.children) as React.ReactElement<{
    children?: React.ReactNode;
    style?: unknown;
    onPress?: () => void;
    disabled?: boolean;
  }>[];
  const styles = createStyles(defaultTheme);
  expect(left.type).toBe(Pressable);
  expect(left.props).toMatchObject({ accessibilityLabel: '返回上一页', onPress: back });
  expect(left.props.style).toEqual([styles.headerControl, styles.side, false]);
  expect(title.type).toBe(Text);
  expect(title.props.style).toMatchObject({ flex: 1, minWidth: 0, textAlign: 'center' });
  expect(right.props.style).toEqual(styles.side);
  const trailing = React.Children.toArray(right.props.children)[0] as React.ReactElement<React.ComponentProps<typeof HeaderActionButton>>;
  expect(trailing.type).toBe(HeaderActionButton);
  const cancel = HeaderActionButton(trailing.props);
  expect(cancel.props).toMatchObject({ disabled: true, onPress: action });
});

it('only replaces the action label with progress while the explicit action is busy', () => {
  const root = CenteredPageHeader({
    title: 'Orders',
    backLabel: 'Back',
    action: { label: 'Refresh', onPress: jest.fn(), busy: true },
  });
  const right = React.Children.toArray(root.props.children)[2] as React.ReactElement<{ children: React.ReactNode }>;
  const trailing = React.Children.toArray(right.props.children)[0] as React.ReactElement<React.ComponentProps<typeof HeaderActionButton>>;
  const refresh = HeaderActionButton(trailing.props);
  expect(refresh.props).toMatchObject({
    accessibilityLabel: 'Refresh',
    accessibilityState: { busy: true, disabled: true },
    disabled: true,
  });
  expect(React.Children.toArray(refresh.props.children)[0]).toMatchObject({ type: ActivityIndicator });
});


it('aligns both control slots to the content gutter while keeping the title centered', () => {
  const root = CenteredPageHeader({
    title: 'Review',
    backLabel: 'Back',
    onBack: jest.fn(),
    action: { label: 'Cancel', onPress: jest.fn() },
    contentAligned: true,
  });
  expect(StyleSheet.flatten(root.props.style).paddingHorizontal).toBe(defaultTheme.spacing.lg);
  const [left, title, right] = React.Children.toArray(root.props.children) as React.ReactElement<{
    style?: React.ComponentProps<typeof View>['style'];
  }>[];
  expect(StyleSheet.flatten(left.props.style)).toMatchObject({
    width: 72, minHeight: 44, alignItems: 'flex-start', backgroundColor: 'transparent',
  });
  expect(StyleSheet.flatten(right.props.style)).toMatchObject({ width: 72, alignItems: 'flex-end' });
  expect(StyleSheet.flatten(title.props.style)).toMatchObject({ textAlign: 'center' });
});

// The address-book header uses this exact combination: Back on the left, Add on the right.
it('centers only the small pressed surface on the arrow and plus without moving either glyph', () => {
  const root = CenteredPageHeader({
    title: 'Address book', backLabel: 'Back', onBack: jest.fn(), contentAligned: true, iconStyle: 'lucide',
    action: { label: 'Add contact', onPress: jest.fn(), icon: React.createElement(AppIcon, { name: 'plus', size: 20 }) },
  });
  const [back, , right] = React.Children.toArray(root.props.children) as React.ReactElement<{ children: unknown }>[];
  const add = HeaderActionButton((right.props.children as React.ReactElement<React.ComponentProps<typeof HeaderActionButton>>).props);
  for (const [control, name] of [[back, 'arrowLeft'], [add, 'plus']] as const) {
    const renderContent = control.props.children as (state: { pressed: boolean }) => React.ReactElement<React.ComponentProps<typeof View>>;
    const idle = renderContent({ pressed: false });
    const down = renderContent({ pressed: true });
    expect(StyleSheet.flatten(down.props.style)).toMatchObject({ alignItems: 'center', justifyContent: 'center' });
    const [feedback, glyph] = React.Children.toArray(down.props.children) as React.ReactElement<React.ComponentProps<typeof View>>[];
    expect(StyleSheet.flatten(feedback.props.style)).toMatchObject({
      position: 'absolute', width: 36, height: 36, borderRadius: defaultTheme.radii.md,
      backgroundColor: defaultTheme.colors.actionPrimarySubtle,
    });
    expect(React.Children.toArray(idle.props.children)).toHaveLength(1);
    expect(glyph).toMatchObject({ type: AppIcon, props: { name } });
    expect(React.Children.toArray(idle.props.children)[0]).toMatchObject({ type: AppIcon, props: { name } });
  }
});
