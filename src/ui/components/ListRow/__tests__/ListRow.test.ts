import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ListRow } from '../ListRow';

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
  }>[];
  const identity = children.find(
    child =>
      child.type === View &&
      React.Children.toArray(child.props.children).some(item => React.isValidElement(item) && item.type === Text),
  );
  const labels = React.Children.toArray(identity?.props.children) as React.ReactElement<{ numberOfLines?: number }>[];
  expect(labels.every(label => label.props.numberOfLines === undefined)).toBe(true);
  expect(children.some(child => child.type === Text && child.props.children === '›')).toBe(true);
  const switchAction = ListRow({ title: 'Switch action', onPress: jest.fn() });
  const switchChildren = React.Children.toArray(switchAction.props.children.props.children) as React.ReactElement<{
    children?: React.ReactNode;
  }>[];
  expect(switchChildren.some(child => child.type === Text && child.props.children === '›')).toBe(false);
});
