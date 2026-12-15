import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { AppSwitchIndicator } from '@ui/components/AppSwitch';
import { SettingsToggleRow } from '../SettingsToggleRow';

jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});

it('has one accessible activation target and includes the full privacy disclosure', () => {
  const change = jest.fn();
  const row = SettingsToggleRow({ title: 'Images', subtitle: 'Contacts provider', value: false, disabled: false, disclosure: true, onValueChange: change });
  expect(row.type).toBe(Pressable);
  expect(row.props).toMatchObject({ accessibilityRole: 'switch', accessibilityLabel: 'Images. Contacts provider', accessibilityState: { checked: false, disabled: false } });
  const indicator = React.Children.toArray(row.props.children({ pressed: false }).props.children)[1] as React.ReactElement<{ value: boolean }>;
  expect(indicator.type).toBe(AppSwitchIndicator);
  expect(indicator.props.value).toBe(false);
  row.props.onPress();
  expect(change).toHaveBeenCalledTimes(1);
  expect(change).toHaveBeenCalledWith(true);
});

it('keeps title and subtitle unchanged while only the indicator shows press feedback', () => {
  const row = SettingsToggleRow({
    title: 'Number formatting', subtitle: 'Use device region', value: true, disabled: false, onValueChange: jest.fn(),
  });
  const idle = React.Children.toArray(row.props.children({ pressed: false }).props.children);
  const pressed = React.Children.toArray(row.props.children({ pressed: true }).props.children);
  expect(StyleSheet.flatten(row.props.style)).not.toHaveProperty('opacity');
  expect(pressed[0]).toEqual(idle[0]);
  expect(pressed[1]).toMatchObject({ type: AppSwitchIndicator, props: { value: true, pressed: true, disabled: false } });
});
