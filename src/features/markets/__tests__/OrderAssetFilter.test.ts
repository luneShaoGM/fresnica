import { renderBottomSheetFrame } from '@ui/components/BottomSheet/__tests__/renderBottomSheetFrame';
import React, { useState } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, View } from 'react-native';

import type { Asset, Offer } from '@capabilities/markets/types';
import { BottomSheet } from '@ui/components/BottomSheet';
import { createStyles as createSheetStyles } from '@ui/components/BottomSheet/styles';
import { AppModal } from '@ui/components/AppModal';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectableChip } from '@ui/components/SelectableChip';
import { defaultTheme } from '@ui/theme';

import { OrderAssetFilter } from '../OrderAssetFilter';

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useMemo: <T,>(factory: () => T): T => factory(),
  useState: jest.fn(),
}));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({ snapshot: { enabled: false } }),
}));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});

const xlm = { kind: 'native' } as const;
const usdc = { kind: 'credit', code: 'USDC', issuer: 'GISSUER' } as const;
const offer: Offer = { id: '1', seller: 'GOWNER', selling: xlm, buying: usdc, amount: '1', price: { n: 2, d: 1 } };

function find<P>(root: React.ReactNode, type: unknown): React.ReactElement<P> {
  const found = findOptional<P>(root, type);
  if (!found) throw new Error('Expected picker element');
  return found;
}

function findOptional<P>(root: React.ReactNode, type: unknown): React.ReactElement<P> | undefined {
  if (!React.isValidElement<{ children?: React.ReactNode }>(root)) return undefined;
  if (root.type === type) return root as React.ReactElement<P>;
  return React.Children.toArray(root.props.children).map(child => findOptional<P>(child, type)).find(Boolean);
}

it('uses the shared picker gutters for the scrolling search and results, and selects the exact asset', () => {
  const slots: unknown[] = [];
  let cursor = 0;
  jest.mocked(useState).mockImplementation((initial?: unknown) => {
    const slot = cursor++;
    if (!(slot in slots)) slots[slot] = initial;
    return [slots[slot], (value: unknown) => { slots[slot] = value; }] as ReturnType<typeof useState>;
  });
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  try {
    const onSelect = jest.fn();
    const draw = () => {
      cursor = 0;
      return OrderAssetFilter({ offers: [offer], onSelect });
    };
    find<React.ComponentProps<typeof SelectableChip>>(draw(), SelectableChip).props.onPress();
    const sheet = find<React.ComponentProps<typeof BottomSheet>>(draw(), BottomSheet);
    expect(sheet.props).toMatchObject({
      avoidAndroidKeyboard: true,
      title: 'activity.filters.asset',
      pickerFooterLabel: 'common.cancel',
    });
    const modal = find<React.ComponentProps<typeof AppModal>>(renderBottomSheetFrame(sheet.props), AppModal);
    const close = find<React.ComponentProps<typeof Pressable>>(modal.props.swipeHeader, Pressable);
    expect(close.props).toMatchObject({ accessibilityLabel: 'common.close', accessibilityRole: 'button' });
    const listProps = () => find<React.ComponentProps<typeof FlatList<Asset>>>(draw(), FlatList).props;
    const styles = createSheetStyles(defaultTheme);
    const gutter = StyleSheet.flatten(listProps().contentContainerStyle)?.paddingHorizontal;
    expect(gutter).toBe(defaultTheme.spacing.md);
    const headerStyle = StyleSheet.flatten(find<React.ComponentProps<typeof View>>(modal.props.swipeHeader, View).props.style);
    expect(gutter).toBe(headerStyle?.paddingLeft ?? headerStyle?.paddingHorizontal);
    expect(gutter).toBe(StyleSheet.flatten(styles.pickerFooter)?.paddingHorizontal);
    expect(listProps().keyboardShouldPersistTaps).toBe('handled');

    const header = listProps().ListHeaderComponent as React.ReactElement;
    find<React.ComponentProps<typeof ListSearchField>>(header, ListSearchField).props.onChangeText('usdc');
    const list = listProps();
    expect(list.data).toEqual([usdc]);
    const selected = list.renderItem?.({ item: usdc, index: 0, separators: {} as never }) as
      React.ReactElement<React.ComponentProps<typeof Pressable>>;
    selected.props.onPress?.({} as never);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(usdc);
    expect(findOptional(draw(), BottomSheet)).toBeUndefined();
  } finally {
    dismiss.mockRestore();
  }
});
