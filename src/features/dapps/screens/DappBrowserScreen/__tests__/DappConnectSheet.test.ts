import React from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { BottomSheet } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';

import { DappConnectSheet } from '../DappConnectSheet';

jest.mock('../../../../../locale', () => ({
  useLocalization: () => ({ t: (key: string) => key }),
}));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme) };
});

type Props = {
  children?: React.ReactNode;
  onClose?: () => void;
  onPress?: () => void;
  label?: string;
  style?: StyleProp<TextStyle>;
  variant?: string;
};

function elements(root: React.ReactNode): React.ReactElement<Props>[] {
  if (!React.isValidElement<Props>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(elements)];
}

it('uses the standard rectangular dismiss button without changing the allow actions', () => {
  const onReject = jest.fn();
  const onAllowOnce = jest.fn();
  const onAllowAlways = jest.fn();
  const nodes = elements(DappConnectSheet({
    visible: true,
    origin: 'https://example.org',
    address: 'GACCOUNT',
    networkLabel: 'Mainnet',
    onReject,
    onAllowOnce,
    onAllowAlways,
  }));

  const heading = nodes.find(node => node.type === Text && node.props.children === 'dapps.permission.connectTitle');
  expect(StyleSheet.flatten(heading?.props.style)).toMatchObject({ minWidth: 0 });
  expect(StyleSheet.flatten(heading?.props.style)?.textAlign).toBeUndefined();
  const button = nodes.find(node => node.type === NativeButton && node.props.label === 'dapps.permission.reject');
  expect(button?.props.variant).toBe('secondary');
  expect(button?.props.onPress).toBe(nodes.find(node => node.type === BottomSheet)?.props.onClose);
  button?.props.onPress?.();
  expect(onReject).toHaveBeenCalledTimes(1);
  expect(onAllowOnce).not.toHaveBeenCalled();
  expect(onAllowAlways).not.toHaveBeenCalled();
  expect(nodes.filter(node => node.type === Pressable).map(node => node.props.onPress)).toEqual([onAllowOnce, onAllowAlways]);
});
