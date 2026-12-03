import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { defaultTheme } from '@ui/theme';
import { CenteredPageHeader } from '../CenteredPageHeader';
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
  expect(left.props).toMatchObject({ accessibilityLabel: '返回上一页', onPress: back, style: styles.side });
  expect(title.type).toBe(Text);
  expect(title.props.style).toMatchObject({ flex: 1, minWidth: 0, textAlign: 'center' });
  expect(right.props.style).toEqual(styles.side);
  const cancel = React.Children.toArray(right.props.children)[0] as React.ReactElement;
  expect(cancel.props).toMatchObject({ disabled: true, onPress: action });
});

it('only replaces the action label with progress while the explicit action is busy', () => {
  const root = CenteredPageHeader({
    title: 'Orders',
    backLabel: 'Back',
    action: { label: 'Refresh', onPress: jest.fn(), busy: true },
  });
  const right = React.Children.toArray(root.props.children)[2] as React.ReactElement<{ children: React.ReactNode }>;
  const refresh = React.Children.toArray(right.props.children)[0] as React.ReactElement<{ children: React.ReactNode }>;
  expect(refresh.props).toMatchObject({
    accessibilityLabel: 'Refresh',
    accessibilityState: { busy: true, disabled: true },
    disabled: true,
  });
  expect(React.Children.toArray(refresh.props.children)[0]).toMatchObject({ type: ActivityIndicator });
});
