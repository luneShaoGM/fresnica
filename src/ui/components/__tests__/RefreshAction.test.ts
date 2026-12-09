import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { RefreshAction } from '../RefreshAction';

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});

it('exposes a reachable refresh action and blocks presses while busy', () => {
  const onPress = jest.fn();
  const idle = RefreshAction({ label: 'Refresh activity', onPress });
  expect(idle.type).toBe(Pressable);
  expect(idle.props.accessibilityLabel).toBe('Refresh activity');
  const atRest = StyleSheet.flatten(idle.props.style({ pressed: false }));
  expect(atRest).toMatchObject({ minWidth: 44, minHeight: 44, backgroundColor: 'transparent' });
  expect(StyleSheet.flatten(idle.props.style({ pressed: true })).backgroundColor).not.toBe('transparent');
  expect((idle.props.children as React.ReactElement).type).toBe(Text);
  idle.props.onPress();
  expect(onPress).toHaveBeenCalledTimes(1);

  const busy = RefreshAction({ label: 'Refresh activity', onPress, busy: true });
  expect(busy.props.disabled).toBe(true);
  expect(busy.props.accessibilityState).toEqual({ busy: true, disabled: true });
  expect((busy.props.children as React.ReactElement).type).toBe(ActivityIndicator);
});
