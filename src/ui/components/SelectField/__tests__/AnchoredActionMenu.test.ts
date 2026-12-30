import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet } from 'react-native';
import { AnchoredActionMenu } from '../AnchoredActionMenu';
import { SelectPopup } from '../SelectOverlay';

jest.mock('react', () => ({ ...jest.requireActual('react'), useState: jest.fn(), useRef: jest.fn(), useLayoutEffect: jest.fn(), useCallback: jest.fn() }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (fn: (theme: unknown) => unknown) => fn(actual.defaultTheme) };
});
beforeEach(() => { AppState.currentState = 'active'; });

function elements(root: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
  if (!React.isValidElement<Record<string, unknown>>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children as React.ReactNode).flatMap(elements)];
}
function buttons(root: React.ReactNode) {
  return elements(root).filter(n => n.type === Pressable) as React.ReactElement<React.ComponentProps<typeof Pressable>>[];
}
function harness() {
  let cursor = 0;
  const slots: unknown[] = [], pending: (() => void)[] = [], cleanup: (() => void)[] = [];
  jest.mocked(useState).mockImplementation((initial?: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [slots[i], (next: unknown) => { slots[i] = next; }] as ReturnType<typeof useState>;
  });
  jest.mocked(useRef).mockImplementation((initial?: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = { current: initial };
    return slots[i] as ReturnType<typeof useRef>;
  });
  jest.mocked(useCallback).mockImplementation((callback, deps) => {
    const i = cursor++;
    const previous = slots[i] as { callback: typeof callback; deps: React.DependencyList } | undefined;
    if (!previous || deps.some((value, n) => !Object.is(value, previous.deps[n]))) slots[i] = { callback, deps };
    return (slots[i] as { callback: typeof callback }).callback;
  });
  jest.mocked(useLayoutEffect).mockImplementation((effect, deps) => {
    const i = cursor++, previous = slots[i] as readonly unknown[] | undefined;
    if (!previous || deps?.some((value, n) => !Object.is(value, previous[n]))) {
      slots[i] = deps;
      pending.push(() => { const dispose = effect(); if (dispose) cleanup.push(dispose); });
    }
  });
  const edit = jest.fn(), remove = jest.fn();
  const props: React.ComponentProps<typeof AnchoredActionMenu> = {
    scopeKey: 'network:node:8443/path', label: 'Options',
    actions: [
      { id: 'edit', label: 'Edit node', accessibilityLabel: 'Edit node: exact', icon: 'pencil', onPress: edit },
      { id: 'remove', label: 'Remove node', accessibilityLabel: 'Remove node: exact', icon: 'trash', danger: true, onPress: remove },
    ],
  };
  return { edit, remove, props,
    draw(patch: Partial<typeof props> = {}) {
      Object.assign(props, patch); cursor = 0;
      const root = AnchoredActionMenu(props);
      pending.splice(0).forEach(run => run());
      return root;
    },
    dispose() { cleanup.forEach(run => run()); },
  };
}

const press = (node: React.ReactElement<React.ComponentProps<typeof Pressable>>) => node.props.onPress?.({} as never);
it('opens only the shared anchored menu, cancels without a command, and dispatches an exact explicit command once', () => {
  const h = harness();
  let root = h.draw();
  expect(buttons(root)).toHaveLength(1);
  const style = buttons(root)[0].props.style;
  expect(StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style)).toMatchObject({ width: 44, height: 44, flexShrink: 0 });
  press(buttons(root)[0]); root = h.draw();
  const popup = elements(root).find(n => n.type === SelectPopup) as React.ReactElement<React.ComponentProps<typeof SelectPopup>>;
  expect(popup.props).toMatchObject({ compact: true, desiredHeight: 120 });
  expect(buttons(root).slice(1).map(n => n.props.accessibilityLabel)).toEqual(['Edit node: exact', 'Remove node: exact']);
  const stale = buttons(root)[2];
  popup.props.dismiss(); press(stale);
  expect(h.edit).not.toHaveBeenCalled(); expect(h.remove).not.toHaveBeenCalled();
  root = h.draw(); press(buttons(root)[0]); root = h.draw();
  const command = buttons(root)[1]; press(command); press(command);
  expect(h.edit).toHaveBeenCalledTimes(1); expect(h.remove).not.toHaveBeenCalled();
  expect(buttons(h.draw())).toHaveLength(1);
});

it.each(['scope', 'busy', 'background', 'unmount', 'permission'] as const)('does not invoke a stale destructive command after %s changes', boundary => {
  const h = harness();
  press(buttons(h.draw())[0]);
  const open = h.draw(); const old = buttons(open)[2];
  if (boundary === 'scope') h.draw({ scopeKey: 'other-network:other-node' });
  else if (boundary === 'busy') h.draw({ disabled: true });
  else if (boundary === 'background') AppState.currentState = 'background';
  else if (boundary === 'unmount') h.dispose();
  else h.draw({ actions: [h.props.actions[0]] });
  press(old);
  expect(h.remove).not.toHaveBeenCalled();
  expect(h.edit).not.toHaveBeenCalled();
});

it('does not render an empty More affordance or activate a disabled menu', () => {
  const h = harness();
  expect(h.draw({ actions: [] })).toBeNull();
  const root = h.draw({ actions: [{ id: 'remove', label: 'Remove', icon: 'trash', onPress: h.remove }], disabled: true });
  expect(buttons(root)[0].props.disabled).toBe(true);
  press(buttons(root)[0]);
  expect(elements(h.draw()).some(n => n.type === SelectPopup)).toBe(false);
  expect(h.remove).not.toHaveBeenCalled();
});
