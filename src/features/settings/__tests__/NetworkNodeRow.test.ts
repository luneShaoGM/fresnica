import React from 'react';
import { AnchoredActionMenu } from '@ui/components/SelectField/AnchoredActionMenu';
import { Pressable, StyleSheet, Text } from 'react-native';
import { createAppearanceTheme } from '@ui/theme/appearanceTheme';
import { NetworkNodeRow, nodeHealthGlyph } from '../NetworkNodeRow';
import { AppIcon } from '@ui/components/AppIcon';
import { SelectPopup } from '@ui/components/SelectField/SelectOverlay';
import { NativeButton } from '@ui/components/NativeButton';
import { AppState } from 'react-native';
import type { NodeHealthMonitor } from '@capabilities/network/NodeHealthMonitor';
import { createStyles, networkNodeActionGeometry } from '../NetworkNodeRow.styles';

jest.mock('react', () => ({ ...jest.requireActual('react'), useState: jest.fn((initial: unknown) => [initial, jest.fn()]),
  useRef: jest.fn((initial: unknown) => ({ current: initial })), useLayoutEffect: jest.fn(),
  useCallback: jest.fn((fn: unknown) => fn), useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get() }));
jest.mock('../../../locale', () => ({ useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en') }));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (fn: (theme: unknown) => unknown) => fn(actual.defaultTheme) };
});

it.each([false, true])('keeps the compact, theme-token row and nonwrapping controls in dark=%s', dark => {
  const theme = createAppearanceTheme(dark);
  const styles = createStyles(theme);
  const row = StyleSheet.flatten(styles.row);
  expect(row).toMatchObject({ flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomColor: theme.colors.separatorSubtle });
  expect(StyleSheet.flatten(styles.identity)).toMatchObject({ flexBasis: 104, flexGrow: 1, flexShrink: 1, minWidth: 0 });
  expect(StyleSheet.flatten(styles.actions)).toMatchObject({ flexDirection: 'row', flexShrink: 0, marginLeft: 'auto' });
  expect(StyleSheet.flatten(styles.actions)).toMatchObject({ flexWrap: 'nowrap' });
  expect(networkNodeActionGeometry).toMatchObject({ width: 44, height: 44, flexShrink: 0 });
  expect(StyleSheet.flatten(styles.last)?.borderBottomWidth).toBe(0);
  expect(StyleSheet.flatten(styles.highlighted)?.backgroundColor).toBe(theme.colors.actionPrimaryMuted);
});

function elements(root: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
  if (!React.isValidElement<Record<string, unknown>>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children as React.ReactNode).flatMap(elements)];
}

it('keeps the full endpoint, distinct status labels, explicit selection and independent refresh/overflow', () => {
  const endpoint = 'https://very-long-horizon-service.example.org:8443/custom/path';
  const onSelect = jest.fn(), onRefresh = jest.fn(), edit = jest.fn(), remove = jest.fn();
  const root = NetworkNodeRow({ scopeKey: 'node-scope', endpoint, preset: true, selected: true, current: true, busy: false,
    onSelect, onRefresh, lastTest: { status: 'reachable', checkedAt: 1 }, menuActions: [
      { id: 'edit', label: 'Edit node', icon: 'pencil', onPress: edit },
      { id: 'remove', label: 'Remove node', icon: 'trash', danger: true, onPress: remove },
    ] });
  const all = elements(root);
  expect(all.find(n => n.type === Text && n.props.children === endpoint)?.props).toMatchObject({ selectable: true, accessibilityLabel: endpoint });
  expect(all.filter(n => n.type === Text).map(n => n.props.children)).toEqual([endpoint]);
  const buttons = all.filter(n => n.type === Pressable) as React.ReactElement<React.ComponentProps<typeof Pressable>>[];
  expect(buttons.map(n => n.props.accessibilityLabel)).toEqual(['Use node: ' + endpoint, 'Test node: ' + endpoint]);
  expect(buttons[0].props.accessibilityState).toMatchObject({ checked: true });
  expect(buttons[0].props.accessibilityHint).toContain('Built-in node · Default node · Current node');
  expect(buttons[1].props.accessibilityHint).toContain('Last test: reachable');
  expect(all.some(n => n.type === AppIcon && n.props.name === 'check')).toBe(true);
  buttons[1].props.onPress?.({} as never);
  expect(onRefresh).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
  expect(edit).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  expect(all.find(n => n.type === AnchoredActionMenu)?.props).toMatchObject({ scopeKey: 'node-scope', disabled: false });
  expect(StyleSheet.flatten(root.props.style).height).toBeUndefined();
  const disabled = elements(NetworkNodeRow({ scopeKey: 'node-scope', endpoint, preset: false, selected: false, current: false,
    busy: true, onSelect, onRefresh, menuActions: [{ id: 'edit', label: 'Edit node', icon: 'pencil', onPress: edit }] }));
  const disabledButtons = disabled.filter(n => n.type === Pressable) as React.ReactElement<React.ComponentProps<typeof Pressable>>[];
  expect(disabledButtons.every(n => n.props.disabled)).toBe(true);
  disabledButtons.forEach(n => n.props.onPress?.({} as never));
  expect(onRefresh).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
  expect(disabled.find(n => n.type === AnchoredActionMenu)?.props.disabled).toBe(true);
});

it('has no selection control for draft-only management and no overflow without allowed actions', () => {
  const root = NetworkNodeRow({ scopeKey: 'draft', endpoint: 'https://node.example', preset: true, selected: true, current: false,
    busy: false, onRefresh: jest.fn() });
  const all = elements(root);
  expect(all.some(n => n.type === AnchoredActionMenu)).toBe(false);
  expect(all.filter(n => n.type === Pressable).map(n => n.props.accessibilityRole)).toEqual(['button']);
});

it('hides all extra visible text on untested rows and only uses the compact default label without a radio', () => {
  const base = { scopeKey: 'scope', endpoint: 'https://node.example/path', preset: true, selected: true,
    current: false, busy: false, onRefresh: jest.fn() };
  const ordinary = elements(NetworkNodeRow({ ...base, onSelect: jest.fn() }));
  expect(ordinary.filter(n => n.type === Text).map(n => n.props.children)).toEqual([base.endpoint]);
  expect(ordinary.filter(n => n.type === AppIcon).map(n => n.props.name)).toEqual(['refresh']);
  expect(ordinary.find(n => n.type === Pressable && n.props.accessibilityLabel === 'Test node: ' + base.endpoint)?.props.accessibilityHint).toBe('Not tested');
  const draft = elements(NetworkNodeRow(base));
  expect(draft.filter(n => n.type === Text).map(n => n.props.children)).toEqual([base.endpoint, 'Default']);
});

it('uses shape and exact evidence, prioritizes either failure over success, and never trusts a mismatched current endpoint', () => {
  const test = { status: 'reachable' as const, checkedAt: 1 };
  const live = { endpoint: 'https://other', generation: 1, phase: 'cooldown' as const };
  expect(nodeHealthGlyph()).toBeUndefined();
  expect(nodeHealthGlyph(test)).toBe('check');
  expect(nodeHealthGlyph(test, live)).toBe('warning');
  expect(nodeHealthGlyph({ status: 'wrong-network', checkedAt: 1 }, { ...live, phase: 'healthy' })).toBe('warning');
  expect(nodeHealthGlyph(undefined, { ...live, phase: 'checking' })).toBe('clock');
  const monitor: NodeHealthMonitor = { getSnapshot: () => live, subscribe: () => () => undefined, retry: jest.fn() };
  const root = NetworkNodeRow({ scopeKey: 'scope', endpoint: 'https://node.example', preset: false, current: true,
    selected: true, onSelect: jest.fn(), busy: false, onRefresh: jest.fn(), monitor });
  expect(elements(root).filter(n => n.type === AppIcon).map(n => n.props.name)).toEqual(['refresh']);
  expect(elements(root).some(n => n.type === AnchoredActionMenu)).toBe(false);
});

function diagnosticHarness() {
  let cursor = 0;
  const slots: unknown[] = [], pending: (() => void)[] = [], cleanups: (() => void)[] = [];
  jest.mocked(React.useState).mockImplementation((initial?: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [slots[i], (next: unknown) => { slots[i] = next; }] as ReturnType<typeof React.useState>;
  });
  jest.mocked(React.useRef).mockImplementation((initial?: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = { current: initial };
    return slots[i] as ReturnType<typeof React.useRef>;
  });
  jest.mocked(React.useCallback).mockImplementation((callback, deps) => {
    const i = cursor++;
    const previous = slots[i] as { callback: typeof callback; deps: React.DependencyList } | undefined;
    if (!previous || deps.some((value, n) => !Object.is(value, previous.deps[n]))) slots[i] = { callback, deps };
    return (slots[i] as { callback: typeof callback }).callback;
  });
  jest.mocked(React.useLayoutEffect).mockImplementation((effect, deps) => {
    const i = cursor++, previous = slots[i] as readonly unknown[] | undefined;
    if (!previous || deps?.some((value, n) => !Object.is(value, previous[n]))) {
      slots[i] = deps;
      pending.push(() => { const dispose = effect(); if (dispose) cleanups.push(dispose); });
    }
  });
  const endpoint = 'https://endpoint.example';
  const monitor: NodeHealthMonitor = { getSnapshot: () => ({ endpoint, generation: 1, phase: 'cooldown', failure: 'unavailable' }),
    subscribe: () => () => undefined, retry: jest.fn() };
  const props: React.ComponentProps<typeof NetworkNodeRow> = { scopeKey: 'scope', endpoint, preset: true, current: true,
    selected: true, busy: false, onRefresh: jest.fn(), monitor, lastTest: { status: 'reachable', checkedAt: 1 } };
  AppState.currentState = 'active';
  return { props, monitor,
    draw(changes: Partial<typeof props> = {}) {
      Object.assign(props, changes); cursor = 0;
      const root = NetworkNodeRow(props);
      pending.splice(0).forEach(run => run());
      return elements(root);
    }, dispose() { cleanups.forEach(run => run()); } };
}

it('offers explicit failure details on the existing More, accessible long press, and retries exactly once without selecting', () => {
  const h = diagnosticHarness();
  let all = h.draw();
  const refresh = all.find(n => n.type === Pressable) as React.ReactElement<React.ComponentProps<typeof Pressable>>;
  expect(refresh.props.accessibilityActions).toEqual([{ name: 'showDetails', label: 'Connection details' }]);
  const menu = all.find(n => n.type === AnchoredActionMenu) as React.ReactElement<React.ComponentProps<typeof AnchoredActionMenu>>;
  expect(menu.props.actions.map(a => a.id)).toEqual(['health-details']);
  menu.props.actions[0].onPress();
  all = h.draw();
  const popup = all.find(n => n.type === SelectPopup) as React.ReactElement<React.ComponentProps<typeof SelectPopup>>;
  expect(popup).toBeDefined();
  expect(elements(popup.props.children).some(n => n.type === Text && n.props.children === 'Retrying connection')).toBe(true);
  const retry = all.find(n => n.type === NativeButton) as React.ReactElement<React.ComponentProps<typeof NativeButton>>;
  retry.props.onPress?.(); retry.props.onPress?.();
  expect(h.monitor.retry).toHaveBeenCalledTimes(1);
  expect(h.props.onRefresh).not.toHaveBeenCalled();
  expect(h.draw().some(n => n.type === SelectPopup)).toBe(false);
  refresh.props.onPress?.({} as never);
  expect(h.props.onRefresh).toHaveBeenCalledTimes(1);
});

it.each(['scope', 'busy', 'background', 'unmount', 'dismiss', 'monitor', 'generation'])('blocks a stale retry after %s', boundary => {
  const h = diagnosticHarness();
  const first = h.draw().find(n => n.type === Pressable) as React.ReactElement<React.ComponentProps<typeof Pressable>>;
  first.props.onLongPress?.({} as never);
  const all = h.draw();
  const retry = all.find(n => n.type === NativeButton) as React.ReactElement<React.ComponentProps<typeof NativeButton>>;
  const popup = all.find(n => n.type === SelectPopup) as React.ReactElement<React.ComponentProps<typeof SelectPopup>>;
  if (boundary === 'scope') h.draw({ scopeKey: 'other' });
  if (boundary === 'busy') h.draw({ busy: true });
  if (boundary === 'background') AppState.currentState = 'background';
  if (boundary === 'unmount') h.dispose();
  if (boundary === 'dismiss') popup.props.dismiss();
  if (boundary === 'monitor') h.draw({ monitor: { ...h.monitor, retry: jest.fn() } });
  if (boundary === 'generation') {
    const changed = jest.spyOn(h.monitor, 'getSnapshot').mockImplementation(() => ({ endpoint: h.props.endpoint, generation: 2, phase: 'cooldown' }));
    h.draw(); changed.mockRestore();
  }
  retry.props.onPress?.();
  expect(h.monitor.retry).not.toHaveBeenCalled();
});
