import React from 'react';
import { Pressable } from 'react-native';

import { AssetCategoryDialog } from '../components/AssetCategoryDialog';

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));

it('opens SDEX from the Assets chooser without replacing the selected asset category', () => {
  const onSelect = jest.fn();
  const onOrders = jest.fn();
  const props = { visible: true, current: 'tokens' as const, showClaimable: true, onClose: jest.fn(), onSelect };
  const findOrders = (element: React.JSX.Element) => React.Children.toArray(element.props.children.props.children).find(child =>
    React.isValidElement<React.ComponentProps<typeof Pressable>>(child) &&
    child.type === Pressable && child.props.accessibilityLabel === 'market.orders',
  );
  expect(findOrders(AssetCategoryDialog(props))).toBeUndefined();
  const orders = findOrders(AssetCategoryDialog({ ...props, onOrders }));
  if (!React.isValidElement<React.ComponentProps<typeof Pressable>>(orders)) throw new Error('missing-orders-button');
  expect(orders.props.accessibilityRole).toBe('button');
  orders.props.onPress?.({} as never);
  expect(onOrders).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
});
