import { renderBottomSheetFrame } from '@ui/components/BottomSheet/__tests__/renderBottomSheetFrame';
import { AppSwitch } from '@ui/components/AppSwitch';
import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { defaultTheme } from '@ui/theme';
import { createStyles as createBottomSheetStyles } from '@ui/components/BottomSheet/styles';
import { createStyles } from '../styles';
import { BottomSheet, SelectField, type SelectFieldProps } from '@ui/components';
import { SelectableChip } from '@ui/components/SelectableChip';
import { NativeButton } from '@ui/components/NativeButton';
import { ActivityFiltersSheet, type ActivityDisplayFilters } from '../ActivityFiltersSheet';

const mockTokenMetadata = {
  enabled: false,
  readDomain: jest.fn<string | undefined, [{ issuer: string }]>(),
};
jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({
    service: { readDomain: mockTokenMetadata.readDomain },
    snapshot: { enabled: mockTokenMetadata.enabled },
  }),
}));
beforeEach(() => {
  mockTokenMetadata.enabled = false;
  mockTokenMetadata.readDomain.mockReset();
});

jest.mock('react', () => ({ ...jest.requireActual('react'), useState: jest.fn() }));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));
jest.mock('@fresnica/ui-native', () => ({ Field: () => null, Button: () => null }));

type Props = {
  disabled?: boolean;
  children?: React.ReactNode;
  label?: string;
  variant?: string;
  appearance?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  onClose?: () => void;
  onValueChange?: (value: boolean) => void;
};
function nodes(root: React.ReactNode): React.ReactElement<Props>[] {
  if (!React.isValidElement<Props>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(nodes)];
}
function selectField(root: React.ReactNode, label: string): React.ReactElement<SelectFieldProps<string>> {
  const field = nodes(root).find(node => node.type === SelectField && node.props.label === label);
  if (!React.isValidElement<SelectFieldProps<string>>(field)) throw new Error(`Missing select field: ${label}`);
  return field;
}
const usd = JSON.stringify(['USD', 'GISSUER']);
const otherUsd = JSON.stringify(['USD', 'GOTHERISSUER']);
const defaults: ActivityDisplayFilters = {
  type: 'all',
  showHidden: false,
  hideDust: true,
  showFailed: false,
  hiddenAssets: new Set(),
  quantity: {},
};
function harness(initial: ActivityDisplayFilters = defaults, assets: readonly string[] = ['native:XLM', usd]) {
  const slots: unknown[] = [];
  let cursor = 0;
  jest.mocked(useState).mockImplementation((initialValue?: unknown) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initialValue;
    return [
      slots[index],
      (update: unknown) => {
        slots[index] = typeof update === 'function' ? update(slots[index]) : update;
      },
    ] as ReturnType<typeof useState>;
  });
  const props = { initial, assets, onClose: jest.fn(), onApply: jest.fn() };
  const draw = () => {
    cursor = 0;
    return ActivityFiltersSheet(props);
  };
  return {
    ...props,
    draw,
    draft: () => slots[0] as ActivityDisplayFilters,
    select(label: string, value: string) {
      const field = selectField(draw(), label);
      field.props.onValueChange(value);
    },
  };
}

it('keeps choices compact and cancelling discards draft changes', () => {
  const h = harness();
  const all = nodes(h.draw());
  expect(all.filter(node => node.type === SelectField)).toHaveLength(3);
  expect(all.filter(node => node.type === SelectableChip).map(node => node.props.appearance))
    .toEqual(['filter', 'filter', 'filter', 'filter']);
  expect(all.findIndex(node => node.type === SelectField && node.props.label === 'Type'))
    .toBeLessThan(all.findIndex(node => node.type === SelectableChip));
  expect(all.some(node => node.props.accessibilityLabel === 'Hide USD · GISSUER')).toBe(false);
  h.select('Type', 'payments');
  h.select('Asset', usd);
  const sheet = h.draw();
  const header = renderBottomSheetFrame(sheet.props).props.swipeHeader;
  const cancel = nodes(header).find(node => node.type === Pressable && node.props.accessibilityLabel === 'Close');
  expect(cancel).toBeDefined();
  expect(cancel?.props.onPress).toBe(all.find(node => node.type === BottomSheet)?.props.onClose);
  cancel?.props.onPress?.();
  expect(h.onClose).toHaveBeenCalledTimes(1);
  expect(h.onApply).not.toHaveBeenCalled();
  expect(h.initial).toEqual(defaults);
});

it('keeps hidden assets as independent draft checkboxes and applies only on Apply', () => {
  const h = harness();
  let all = nodes(h.draw());
  all
    .find(node => node.type === Pressable && node.props.accessibilityLabel === 'Manage hidden assets')
    ?.props.onPress?.();
  all = nodes(h.draw());
  all.find(node => node.props.accessibilityLabel === 'Hide USD · GISSUER')?.props.onPress?.();
  all
    .find(node => node.type === AppSwitch && node.props.accessibilityLabel === 'Show hidden activity')
    ?.props.onValueChange?.(true);
  all.find(node => node.type === AppSwitch && node.props.accessibilityLabel === 'Hide dust')?.props.onValueChange?.(false);
  expect(h.initial.hiddenAssets.size).toBe(0);
  expect(h.onApply).not.toHaveBeenCalled();
  all = nodes(h.draw());
  expect(all.some(node => node.props.accessibilityLabel === 'Hide XLM · ')).toBe(false);
  expect(all.some(node => node.type === NativeButton && node.props.label === 'Refresh activity')).toBe(false);
  all.find(node => node.type === NativeButton && node.props.label === 'Apply')?.props.onPress?.();
  expect(h.onApply).toHaveBeenCalledWith(
    expect.objectContaining({
      showHidden: true,
      hideDust: false,
      hiddenAssets: new Set([usd]),
      quantity: {},
    }),
  );
});

it('offers explicit all/unset choices while direction and comparison remain independently toggleable', () => {
  const h = harness({
    ...defaults,
    type: 'payments',
    quantity: { direction: 'incoming', asset: usd, comparison: 'at-most', amount: '25' },
  });
  h.select('Type', 'all');
  h.select('Asset', '');
  h.select('Quantity', '');
  expect(h.draft()).toMatchObject({ type: 'all', quantity: { direction: 'incoming', comparison: 'at-most' } });
  expect(h.draft().quantity.asset).toBeUndefined();
  expect(h.draft().quantity.amount).toBeUndefined();
  const all = nodes(h.draw());
  all.find(node => node.type === SelectableChip && node.props.label === 'Received')?.props.onPress?.();
  expect(h.draft().quantity.direction).toBeUndefined();
  expect(h.draft().quantity.comparison).toBe('at-most');
});

it('preserves same-code issuer identity and shows a selected asset even after loaded rows change', () => {
  const h = harness({ ...defaults, quantity: { asset: usd } }, ['native:XLM', otherUsd]);
  const field = selectField(h.draw(), 'Asset');
  expect(field.props.value).toBe(usd);
  expect(field.props.options).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ value: usd, label: 'USD', description: 'GISSUER' }),
      expect.objectContaining({ value: otherUsd, label: 'USD', description: 'GOTH...SUER' }),
      expect.objectContaining({ value: '' }),
    ]),
  );
  field.props.onValueChange(otherUsd);
  expect(h.draft().quantity.asset).toBe(otherUsd);
});


it('uses a cached domain in the quantity option while preserving full issuer and the exact filter key', () => {
  mockTokenMetadata.enabled = true;
  mockTokenMetadata.readDomain.mockReturnValue('issuer.example');
  const h = harness({ ...defaults, quantity: { asset: usd } });
  const field = selectField(h.draw(), 'Asset');
  expect(field.props.options).toContainEqual(expect.objectContaining({
    value: usd, description: 'issuer.example', descriptionNumberOfLines: 1,
    searchText: 'GISSUER', accessibilityLabel: 'USD, GISSUER',
  }));
});

it('does not apply a partially entered amount comparison', () => {
  const h = harness();
  const compare = nodes(h.draw()).find(node => node.type === SelectableChip && node.props.label === 'At most (≤)');
  compare?.props.onPress?.();
  const apply = () => nodes(h.draw()).find(node => node.type === NativeButton && node.props.label === 'Apply');
  expect(apply()?.props.disabled).toBe(true);
  apply()?.props.onPress?.();
  expect(h.onApply).not.toHaveBeenCalled();
  h.select('Quantity', '100');
  expect(apply()?.props.disabled).toBe(false);
  apply()?.props.onPress?.();
  expect(h.onApply).toHaveBeenCalledWith(expect.objectContaining({ quantity: { comparison: 'at-most', amount: '100' } }));
});

it('does not add a second bottom inset after the standard sheet panel inset', () => {
  expect(StyleSheet.flatten(createStyles(defaultTheme).sheetContent)).not.toHaveProperty('paddingBottom');
  expect(StyleSheet.flatten(createBottomSheetStyles(defaultTheme).panel)).toMatchObject({ paddingBottom: defaultTheme.spacing.lg });
});
