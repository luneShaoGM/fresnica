import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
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
  expect((left.props.style as (state: { pressed: boolean }) => unknown)({ pressed: false })).toEqual([styles.headerControl, styles.side, false, false]);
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
  const backStyle = (left as React.ReactElement<{
    style: (state: { pressed: boolean }) => React.ComponentProps<typeof View>['style'];
  }>).props.style;
  expect(StyleSheet.flatten(backStyle({ pressed: false }))).toMatchObject({
    width: 72, minHeight: 44, alignItems: 'flex-start', backgroundColor: 'transparent',
  });
  expect(StyleSheet.flatten(right.props.style)).toMatchObject({ width: 72, alignItems: 'flex-end' });
  expect(StyleSheet.flatten(title.props.style)).toMatchObject({ textAlign: 'center' });
});
