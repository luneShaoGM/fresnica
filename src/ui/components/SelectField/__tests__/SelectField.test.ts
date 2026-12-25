import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppIcon } from '../../AppIcon';
import { ListSearchField } from '../../ListQueryHeader';
import { SelectPopup } from '../SelectOverlay';
import { SelectField, type SelectFieldProps } from '../SelectField';

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: jest.fn(),
  useRef: jest.fn(),
  useEffect: jest.fn(),
  useLayoutEffect: jest.fn(),
}));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});

beforeEach(() => { AppState.currentState = 'active'; });

function elements(root: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
  if (!React.isValidElement<Record<string, unknown>>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children as React.ReactNode).flatMap(elements)];
}

function buttons(root: React.ReactNode) {
  return elements(root).filter(node => node.type === Pressable) as React.ReactElement<
    React.ComponentProps<typeof Pressable>
  >[];
}

function harness() {
  const slots: unknown[] = [];
  const pending: (() => void)[] = [];
  const cleanup: (() => void)[] = [];
  let cursor = 0;
  jest.mocked(useState).mockImplementation((initial?: unknown) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial;
    return [
      slots[index],
      (value: unknown) => {
        slots[index] = typeof value === 'function' ? value(slots[index]) : value;
      },
    ] as ReturnType<typeof useState>;
  });
  jest.mocked(useRef).mockImplementation((initial?: unknown) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = { current: initial };
    return slots[index] as ReturnType<typeof useRef>;
  });
  const scheduleEffect: typeof useEffect = (effect, deps) => {
    const index = cursor++;
    const previous = slots[index] as readonly unknown[] | undefined;
    if (!previous || deps?.some((value, i) => !Object.is(value, previous[i]))) {
      slots[index] = deps;
      pending.push(() => {
        const dispose = effect();
        if (dispose) cleanup.push(dispose);
      });
    }
  };
  jest.mocked(useEffect).mockImplementation(scheduleEffect);
  jest.mocked(useLayoutEffect).mockImplementation(scheduleEffect);
  const onValueChange = jest.fn();
  const props: SelectFieldProps<string> = {
    label: 'Asset',
    value: 'one',
    options: [
      { value: 'one', label: 'USD', description: 'GISSUERONE' },
      { value: 'two', label: 'USD', description: 'GISSUERTWO' },
      { value: 'blocked', label: 'Blocked', disabled: true },
    ],
    onValueChange,
    search: { label: 'Search code or issuer', emptyLabel: 'No matching assets' },
  };
  return {
    onValueChange,
    draw(patch: Partial<SelectFieldProps<string>> = {}) {
      Object.assign(props, patch);
      cursor = 0;
      const root = SelectField(props);
      pending.splice(0).forEach(run => run());
      return root;
    },
    unmount() {
      cleanup.forEach(dispose => dispose());
    },
  };
}

it('starts compact and closing without a choice leaves the value untouched', () => {
  const h = harness();
  let root = h.draw();
  expect(buttons(root)).toHaveLength(1);
  expect(buttons(root)[0].props.accessibilityLabel).toBe('Asset: USD, GISSUERONE');
  buttons(root)[0].props.onPress?.({} as never);
  root = h.draw();
  expect(buttons(root)[0].props.accessibilityState?.expanded).toBe(true);
  const oldChoice = buttons(root)[2].props.onPress;
  buttons(root)[0].props.onPress?.({} as never);
  oldChoice?.({} as never);
  expect(buttons(h.draw())).toHaveLength(1);
  expect(h.onValueChange).not.toHaveBeenCalled();
});

it('searches full issuer and selects the exact same-code asset once', () => {
  const h = harness();
  buttons(h.draw())[0].props.onPress?.({} as never);
  let root = h.draw();
  const search = elements(root).find(node => node.type === ListSearchField) as React.ReactElement<
    React.ComponentProps<typeof ListSearchField>
  >;
  search.props.onChangeText?.('issuertwo');
  root = h.draw();
  const choices = buttons(root).filter(button => button.props.accessibilityRole === 'radio');
  expect(choices).toHaveLength(1);
  expect(choices[0].props.accessibilityLabel).toBe('USD, GISSUERTWO');
  choices[0].props.onPress?.({} as never);
  choices[0].props.onPress?.({} as never);
  expect(h.onValueChange).toHaveBeenCalledTimes(1);
  expect(h.onValueChange).toHaveBeenCalledWith('two');
  expect(buttons(h.draw())).toHaveLength(1);
  buttons(h.draw())[0].props.onPress?.({} as never);
  root = h.draw();
  expect(buttons(root).filter(button => button.props.accessibilityRole === 'radio')).toHaveLength(3);
});

it('searches hidden identity text and keeps a normal subtitle to one line', () => {
  const h = harness();
  const options = [
    { value: 'one', label: 'USD', description: 'one.example', searchText: 'GISSUERONE', descriptionNumberOfLines: 1 },
    { value: 'two', label: 'USD', description: 'two.example', searchText: 'GISSUERTWO', descriptionNumberOfLines: 1 },
  ];
  buttons(h.draw({ options }))[0].props.onPress?.({} as never);
  const search = elements(h.draw()).find(node => node.type === ListSearchField) as React.ReactElement<
    React.ComponentProps<typeof ListSearchField>
  >;
  search.props.onChangeText?.('issuertwo');
  const root = h.draw();
  expect(buttons(root).filter(button => button.props.accessibilityRole === 'radio')).toHaveLength(1);
  expect(elements(root).find(node => node.type === Text && node.props.children === 'two.example')?.props.numberOfLines).toBe(1);
});

it('runs the separate menu action without choosing a value, and retires stale taps', () => {
  const h = harness();
  const onPress = jest.fn();
  buttons(h.draw({ menuAction: { label: 'Manage nodes', onPress } }))[0].props.onPress?.({} as never);
  const root = h.draw();
  const action = buttons(root).find(button => button.props.accessibilityLabel === 'Manage nodes');
  expect(action?.props.accessibilityRole).toBe('button');
  action?.props.onPress?.({} as never);
  action?.props.onPress?.({} as never);
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(h.onValueChange).not.toHaveBeenCalled();
  expect(buttons(h.draw())).toHaveLength(1);
});

it('reselecting the current option only closes and does not clear a consumer input', () => {
  const h = harness();
  buttons(h.draw())[0].props.onPress?.({} as never);
  const root = h.draw();
  buttons(root)
    .find(button => button.props.accessibilityRole === 'radio' && button.props.accessibilityState?.selected)
    ?.props.onPress?.({} as never);
  expect(h.onValueChange).not.toHaveBeenCalled();
  expect(buttons(h.draw())).toHaveLength(1);
});

it('blocks disabled or removed choices, including a callback captured before disabling', () => {
  const h = harness();
  buttons(h.draw())[0].props.onPress?.({} as never);
  let root = h.draw();
  buttons(root)
    .find(button => button.props.accessibilityLabel === 'Blocked')
    ?.props.onPress?.({} as never);
  expect(h.onValueChange).not.toHaveBeenCalled();
  const staleChoice = buttons(root)[2].props.onPress;
  root = h.draw({ disabled: true });
  expect(buttons(root)).toHaveLength(1);
  expect(buttons(root)[0].props.disabled).toBe(true);
  staleChoice?.({} as never);
  expect(h.onValueChange).not.toHaveBeenCalled();
  buttons(h.draw({ disabled: false }))[0].props.onPress?.({} as never);
  root = h.draw();
  const removedChoice = buttons(root)[2].props.onPress;
  h.draw({ options: [{ value: 'one', label: 'USD', description: 'GISSUERONE' }] });
  removedChoice?.({} as never);
  expect(h.onValueChange).not.toHaveBeenCalled();
});

it('offers an empty search result and lets accessibility escape cancel without selecting', () => {
  const h = harness();
  buttons(h.draw())[0].props.onPress?.({} as never);
  let root = h.draw();
  const search = elements(root).find(node => node.type === ListSearchField) as React.ReactElement<
    React.ComponentProps<typeof ListSearchField>
  >;
  search.props.onChangeText?.('missing');
  root = h.draw();
  expect(elements(root).some(node => node.type === Text && node.props.children === 'No matching assets')).toBe(true);
  (root as React.ReactElement<React.ComponentProps<typeof View>>).props.onAccessibilityEscape?.();
  expect(buttons(h.draw())).toHaveLength(1);
  expect(h.onValueChange).not.toHaveBeenCalled();
});

it('retires callbacks when the field is unmounted', () => {
  const h = harness();
  buttons(h.draw())[0].props.onPress?.({} as never);
  const root = h.draw();
  h.unmount();
  buttons(root)[2].props.onPress?.({} as never);
  expect(h.onValueChange).not.toHaveBeenCalled();
});

it('shows shared wallet, chevron and selected Lucide icons for a payer trigger', () => {
  const h = harness();
  const icons = (root: React.ReactNode) => elements(root).filter(node => node.type === AppIcon).map(node => node.props.name);
  let root = h.draw({ leadingIcon: 'wallet' });
  expect(icons(root)).toEqual(['wallet', 'chevronDown']);
  buttons(root)[0].props.onPress?.({} as never);
  root = h.draw();
  expect(icons(root)).toEqual(['wallet', 'chevronUp', 'check']);
  expect(buttons(root)[0].props.accessibilityState?.expanded).toBe(true);
});

it('keeps Settings label and compact trigger in one row, with full-width options outside it', () => {
  const h = harness();
  let root = h.draw({ appearance: 'setting', label: 'Currency', search: undefined });
  const row = React.Children.toArray(root.props.children)[0];
  expect(elements(row).some(node => node.type === Text && node.props.children === 'Currency')).toBe(true);
  expect(buttons(row)).toHaveLength(1);
  const hit = buttons(row)[0];
  const hitStyle = hit.props.style;
  expect(StyleSheet.flatten(typeof hitStyle === 'function' ? hitStyle({ pressed: false }) : hitStyle)?.minHeight).toBe(44);
  const surface = React.Children.toArray(hit.props.children as React.ReactNode)[0];
  expect(React.isValidElement<{style: StyleProp<ViewStyle>}>(surface) && StyleSheet.flatten(surface.props.style)?.minHeight).toBe(36);
  expect(buttons(row)[0].props.accessibilityLabel).toBe('Currency: USD, GISSUERONE');
  buttons(row)[0].props.onPress?.({} as never);
  root = h.draw();
  expect(buttons(React.Children.toArray(root.props.children)[0])).toHaveLength(1);
  const options = buttons(root).filter(button => button.props.accessibilityRole === 'radio');
  expect(options).toHaveLength(3);
  options[1].props.onPress?.({} as never);
  expect(h.onValueChange).toHaveBeenCalledWith('two');
});

it('puts choices only in the popup and retires an old selection after reopening or leaving the foreground', () => {
  const h = harness();
  buttons(h.draw())[0].props.onPress?.({} as never);
  const opened = h.draw();
  const popup = elements(opened).find(node => node.type === SelectPopup)!;
  expect(buttons(popup).filter(button => button.props.accessibilityRole === 'radio')).toHaveLength(3);
  const stale = buttons(popup)[1].props.onPress;
  (popup.props.dismiss as () => void)();
  buttons(h.draw())[0].props.onPress?.({} as never);
  const current = buttons(h.draw())[2].props.onPress;
  stale?.({} as never);
  expect(h.onValueChange).not.toHaveBeenCalled();
  AppState.currentState = 'background';
  current?.({} as never);
  expect(h.onValueChange).not.toHaveBeenCalled();
});
