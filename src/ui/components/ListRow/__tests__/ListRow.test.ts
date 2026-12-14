import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ListRow } from '../ListRow';
import { AppIcon } from '../../AppIcon';

jest.mock('react', () => ({ ...jest.requireActual('react'), useContext: () => null }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

it('adds a chevron only to navigation rows and lets long labels wrap', () => {
  const navigate = ListRow({
    title: 'Long localized navigation title',
    subtitle: 'Long subtitle',
    onPress: jest.fn(),
    navigation: true,
  });
  expect(navigate.type).toBe(Pressable);
  const children = React.Children.toArray(navigate.props.children.props.children) as React.ReactElement<{
    children?: React.ReactNode;
    numberOfLines?: number;
    name?: string;
  }>[];
  const identity = children.find(
    child =>
      child.type === View &&
      React.Children.toArray(child.props.children).some(item => React.isValidElement(item) && item.type === Text),
  );
  const labels = React.Children.toArray(identity?.props.children) as React.ReactElement<{ numberOfLines?: number }>[];
  expect(labels.every(label => label.props.numberOfLines === undefined)).toBe(true);
  expect(children.some(child => child.type === AppIcon && child.props.name === 'chevronRight')).toBe(true);
  const switchAction = ListRow({ title: 'Switch action', onPress: jest.fn() });
  const switchChildren = React.Children.toArray(switchAction.props.children.props.children) as React.ReactElement<{
    children?: React.ReactNode;
    name?: string;
  }>[];
  expect(switchChildren.some(child => child.type === AppIcon && child.props.name === 'chevronRight')).toBe(false);
});

it('applies measured settings and security row dimensions without restyling existing rows', () => {
  const onPress = jest.fn();
  const settings = ListRow({ title: 'Settings', subtitle: 'Details', onPress, appearance: 'settings', last: true, navigation: true });
  expect(StyleSheet.flatten(settings.props.style({ pressed: false }))).toMatchObject({
    minHeight: 56, paddingHorizontal: 13, paddingVertical: 10, gap: 11, borderBottomWidth: 0,
  });
  settings.props.onPress();
  expect(onPress).toHaveBeenCalledTimes(1);
  const security = ListRow({ title: 'Biometrics', appearance: 'security' });
  expect(StyleSheet.flatten(security.props.style)).toMatchObject({
    minHeight: 62, paddingHorizontal: 13, paddingVertical: 11,
  });
  expect(StyleSheet.flatten(ListRow({ title: 'Default' }).props.style)).toMatchObject({ minHeight: 64 });
});
