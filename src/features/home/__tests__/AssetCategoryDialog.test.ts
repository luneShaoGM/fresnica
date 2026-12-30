import { renderBottomSheetFrame } from '@ui/components/BottomSheet/__tests__/renderBottomSheetFrame';
import React from 'react';
import { Pressable } from 'react-native';
import { BottomSheet } from '@ui/components/BottomSheet';
import { AppIcon } from '@ui/components/AppIcon';
import { AssetCategoryDialog } from '../components/AssetCategoryDialog';

jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});

function buttons(node: React.ReactNode): React.ReactElement<React.ComponentProps<typeof Pressable>>[] {
  return React.Children.toArray(node).flatMap(child => {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return [];
    return child.type === Pressable
      ? [child as React.ReactElement<React.ComponentProps<typeof Pressable>>]
      : buttons(child.props.children);
  });
}

it('uses the compact shared sheet and design order; Orders is a navigation action, not a selected category', () => {
  const onSelect = jest.fn(), onOrders = jest.fn(), onClose = jest.fn();
  const tree = AssetCategoryDialog({
    visible: true, current: 'pools', showClaimable: true, showPools: true, showContracts: true, onClose, onSelect, onOrders,
  });
  expect(tree.type).toBe(BottomSheet);
  expect(tree.props.variant).toBe('content');
  const options = buttons(tree.props.children);
  expect(options.map(x => x.props.accessibilityLabel)).toEqual([
    'claimable.category.assets', 'claimable.category.claimable', 'market.pools', 'assets.contract.category', 'market.orders',
  ]);
  expect(options[2].props.accessibilityState?.selected).toBe(true);
  expect(React.Children.toArray(options[2].props.children as React.ReactNode).some(icon =>
    React.isValidElement<{ name: string }>(icon) && icon.type === AppIcon && icon.props.name === 'check',
  )).toBe(true);
  expect(options[4].props.accessibilityRole).toBe('button');
  options[0].props.onPress?.({} as never);
  options[4].props.onPress?.({} as never);
  buttons(renderBottomSheetFrame(tree.props).props.swipeHeader)[0].props.onPress?.({} as never);
  expect(onSelect).toHaveBeenCalledWith('tokens');
  expect(onOrders).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('does not show unsupported categories or Orders without their services', () => {
  const tree = AssetCategoryDialog({ visible: true, current: 'tokens', showClaimable: false, onClose: jest.fn(), onSelect: jest.fn() });
  expect(buttons(tree.props.children).map(x => x.props.accessibilityLabel)).toEqual(['claimable.category.assets']);
});
