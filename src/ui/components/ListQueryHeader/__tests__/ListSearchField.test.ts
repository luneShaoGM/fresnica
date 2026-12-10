import React from 'react';
import { Pressable, StyleSheet, TextInput } from 'react-native';

import { defaultTheme } from '@ui/theme';
import { ListSearchField } from '..';

jest.mock('react', () => ({ ...jest.requireActual('react'), useState: (value: boolean) => [value, jest.fn()] }));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../../locale/localization').createLocalization('en'),
}));

it('provides one accessible clear action without touching any external filter state', () => {
  const onChangeText = jest.fn();
  const root = ListSearchField({ label: 'Search activity', value: 'USD', onChangeText });
  const children = React.Children.toArray(root.props.children);
  const input = children.find(node => React.isValidElement(node) && node.type === TextInput);
  const clear = children.find(node => React.isValidElement(node) && node.type === Pressable);
  if (!React.isValidElement<React.ComponentProps<typeof TextInput>>(input) ||
      !React.isValidElement<React.ComponentProps<typeof Pressable>>(clear)) throw new Error('missing search controls');
  expect(input.props).toMatchObject({ accessibilityLabel: 'Search activity', value: 'USD', returnKeyType: 'search' });
  expect(clear.props).toMatchObject({ accessibilityLabel: 'Clear search', accessibilityRole: 'button' });
  const style = clear.props.style;
  expect(StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style)).toMatchObject({
    width: 44, minHeight: 44,
  });
  clear.props.onPress?.({} as never);
  expect(onChangeText).toHaveBeenCalledTimes(1);
  expect(onChangeText).toHaveBeenCalledWith('');
  expect(StyleSheet.flatten(root.props.style).backgroundColor).toBe(defaultTheme.colors.surface);
});

it('omits the clear control for empty text and disables it when the field is disabled', () => {
  const props = { label: 'Search', value: '', onChangeText: jest.fn() };
  const hasClear = (value: string, disabled: boolean) =>
    React.Children.toArray(ListSearchField({ ...props, value, disabled }).props.children)
      .find(node => React.isValidElement(node) && node.type === Pressable);
  expect(hasClear('', false)).toBeUndefined();
  expect(hasClear('USD', true)).toMatchObject({ props: { disabled: true } });
});
