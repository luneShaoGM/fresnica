import { renderBottomSheetFrame } from '@ui/components/BottomSheet/__tests__/renderBottomSheetFrame';
import React from 'react';
import { AssetCategoryDialog } from '../AssetCategoryDialog';

jest.mock('@ui/components', () => ({ AppModal: () => null }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));

type Option = React.ReactElement<{
  accessibilityLabel: string;
  accessibilityRole: string;
  accessibilityState: { selected?: boolean };
  onPress: () => void;
}>;
function options(showClaimable: boolean, current: 'tokens' | 'claimable', onSelect = jest.fn()) {
  const root = AssetCategoryDialog({
    visible: true,
    current,
    showClaimable,
    onClose: jest.fn(),
    onSelect,
  });
  const nodes = React.Children.toArray((root.props.children as React.ReactElement<{ children?: React.ReactNode }>).props.children).filter(
    child => React.isValidElement<{ accessibilityRole?: string }>(child) && child.props.accessibilityRole === 'radio',
  ) as Option[];
  return { root, nodes, onSelect };
}

describe('Stellar-style Home asset category chooser', () => {
  it('offers a separate in-place LP category when the pool Capability is available', () => {
    const select = jest.fn();
    const root = AssetCategoryDialog({
      visible: true,
      current: 'pools',
      showPools: true,
      showClaimable: true,
      onClose: jest.fn(),
      onSelect: select,
    });
    const nodes = React.Children.toArray((root.props.children as React.ReactElement<{ children?: React.ReactNode }>).props.children).filter(
      child => React.isValidElement<{ accessibilityRole?: string }>(child) && child.props.accessibilityRole === 'radio',
    ) as Option[];
    expect(nodes.map(node => node.props.accessibilityLabel)).toEqual([
      'claimable.category.assets',
      'claimable.category.claimable',
      'market.pools',
    ]);
    expect(nodes[2].props.accessibilityState.selected).toBe(true);
    nodes[2].props.onPress();
    expect(select).toHaveBeenCalledWith('pools');
  });
  it('shows only Assets when the current network/account has never seen Claimable and Developer Mode is off', () => {
    const { root, nodes } = options(false, 'tokens');
    expect(root.props.visible).toBe(true);
    expect(nodes.map(node => node.props.accessibilityLabel)).toEqual(['claimable.category.assets']);
    expect(nodes[0].props.accessibilityState.selected).toBe(true);
  });

  it('selects Claimable in place when the pool Capability is absent', () => {
    const { nodes, onSelect } = options(true, 'tokens');
    expect(nodes.map(node => node.props.accessibilityLabel)).toEqual([
      'claimable.category.assets',
      'claimable.category.claimable',
    ]);
    expect(nodes[1].props.accessibilityState.selected).toBe(false);
    nodes[1].props.onPress();
    expect(onSelect).toHaveBeenCalledWith('claimable');
  });

  it('shows a dismiss control without switching the current category', () => {
    const close = jest.fn();
    const root = AssetCategoryDialog({
      visible: true,
      current: 'claimable',
      showClaimable: true,
      onClose: close,
      onSelect: jest.fn(),
    });
    const heading = renderBottomSheetFrame(root.props).props.swipeHeader as React.ReactElement<{ children?: React.ReactNode }>;
    const buttons = (node: React.ReactNode): Array<React.ReactElement<{
      children?: React.ReactNode; accessibilityLabel?: string; onPress?: () => void;
    }>> =>
      React.isValidElement<{ children?: React.ReactNode; accessibilityLabel?: string; onPress?: () => void }>(node)
        ? [node, ...React.Children.toArray(node.props.children).flatMap(buttons)] : [];
    const button = buttons(heading).find(child => child.props.accessibilityLabel === 'common.close');
    expect(button).toBeDefined();
    button?.props.onPress?.();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('returns from Claimable to Assets without navigating to a new page', () => {
    const { nodes, onSelect } = options(true, 'claimable');
    expect(nodes[1].props.accessibilityState.selected).toBe(true);
    nodes[0].props.onPress();
    expect(onSelect).toHaveBeenCalledWith('tokens');
  });
});

it('exposes contract assets only when the network-bound product is available', () => {
  const onSelect = jest.fn();
  const root = AssetCategoryDialog({
    visible: true, current: 'contracts', showClaimable: false, showContracts: true,
    onClose: jest.fn(), onSelect,
  });
  const nodes = React.Children.toArray((root.props.children as React.ReactElement<{ children?: React.ReactNode }>).props.children).filter(
    child => React.isValidElement<{ accessibilityRole?: string }>(child) && child.props.accessibilityRole === 'radio',
  ) as Option[];
  expect(nodes.map(node => node.props.accessibilityLabel)).toEqual(['claimable.category.assets', 'assets.contract.category']);
  expect(nodes[1].props.accessibilityState.selected).toBe(true);
  nodes[1].props.onPress();
  expect(onSelect).toHaveBeenCalledWith('contracts');
});
