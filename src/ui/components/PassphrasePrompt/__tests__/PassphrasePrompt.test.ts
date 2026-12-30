import React from 'react';
import { AppState, ScrollView, StyleSheet, type AppStateStatus } from 'react-native';
import { PassphrasePrompt } from '../PassphrasePrompt';
import { PassphraseInput } from '../../PassphraseInput';
import { Button } from '../../Button';
import { BottomSheet } from '../../BottomSheet';
import { defaultTheme } from '../../../theme';
let mockCleanup: (() => void) | undefined;
jest.mock('../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => ({
  'common.cancel': 'Cancel',
  'accounts.add.currentPassphrase': 'Current App Passphrase',
  'accounts.add.currentPassphrasePlaceholder': 'Enter current App Passphrase',
  'passphrase.prompt.title': 'Verify App Passphrase',
  'passphrase.prompt.verify': 'Verify',
} as Record<string, string>)[key] ?? key }) }));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useRef: (current: unknown) => ({ current }),
  useEffect: (fn: () => (() => void) | undefined) => {
    mockCleanup = fn();
  },
}));
jest.mock('../../../theme', () => {
  const actual = jest.requireActual('../../../theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
function fixture(overrides: Partial<Parameters<typeof PassphrasePrompt>[0]> = {}) {
  let lifecycle!: (state: AppStateStatus) => void;
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, fn) => {
    lifecycle = fn;
    return { remove };
  });
  const props = {
    visible: true,
    busy: false,
    confirmLabel: 'Confirm and sign',
    inputRef: { current: { consume: jest.fn(), clear: jest.fn() } },
    hasValue: false,
    onPresenceChange: jest.fn(),
    onConfirm: jest.fn(),
    onCancel: jest.fn(),
    onExpire: jest.fn(),
    ...overrides,
  };
  const root = PassphrasePrompt(props);
  const nodes: React.ReactElement<Record<string, unknown>>[] = [];
  const visit = (node: React.ReactNode) => {
    if (!React.isValidElement<Record<string, unknown>>(node)) return;
    nodes.push(node);
    React.Children.forEach(node.props.children as React.ReactNode, visit);
  };
  visit(root);
  return { props, root, nodes, lifecycle: (state: AppStateStatus) => lifecycle(state), remove };
}
beforeEach(() => {
  AppState.currentState = 'active';
  jest.useFakeTimers();
  mockCleanup = undefined;
});
afterEach(() => {
  mockCleanup?.();
  jest.useRealTimers();
  jest.restoreAllMocks();
});
it('renders an autofocus uncontrolled input only when visible and gates signing on presence', () => {
  const h = fixture();
  const field = h.nodes.find(node => node.type === PassphraseInput)!;
  expect(field.props.autoFocus).toBe(true);
  expect(field.props.allowVisibilityToggle).toBe(true);
  expect(field.props.value).toBeUndefined();
  const sign = h.nodes.find(node => node.type === Button && node.props.label === 'Confirm and sign')!;
  expect(sign.props.disabled).toBe(true);
  expect(h.props.onConfirm).not.toHaveBeenCalled();
});
it('renders the common verification title, field copy and side-by-side cancel and verify in the compact sheet', () => {
  const description = 'Your passphrase encrypts the new account’s keys.';
  const h = fixture({ description, confirmLabel: undefined });
  expect(h.root?.type).toBe(BottomSheet);
  expect(h.root?.props).toMatchObject({ title: 'Verify App Passphrase', variant: 'content', avoidAndroidKeyboard: true });
  expect(h.nodes.some(node => node.props.children === description)).toBe(true);
  expect(h.nodes.some(node => node.props.children === 'Current App Passphrase')).toBe(true);
  expect(h.nodes.find(node => node.type === PassphraseInput)?.props).toMatchObject({
    label: 'Current App Passphrase', placeholder: 'Enter current App Passphrase',
  });
  expect(h.nodes.filter(node => node.type === Button).map(node => node.props.label)).toEqual(['Cancel', 'Verify']);
  expect(h.nodes.find(node => node.type === Button && node.props.label === 'Verify')?.props.disabled).toBe(true);
});

it('clears the field when Cancel or the shared sheet close is requested without confirming', () => {
  for (const fromHeader of [false, true]) {
    const h = fixture({ hasValue: true });
    const close = fromHeader ? h.root?.props.onClose :
      h.nodes.find(node => node.type === Button && node.props.label === 'Cancel')?.props.onPress;
    (close as () => void)();
    expect(h.props.inputRef.current?.clear).toHaveBeenCalledTimes(1);
    expect(h.props.onCancel).toHaveBeenCalledTimes(1);
    expect(h.props.onConfirm).not.toHaveBeenCalled();
  }
});
it('hides the prompt when closed or inactive and never signs from dismissal', () => {
  expect(fixture({ visible: false }).root).toBeNull();
  const h = fixture({ active: false });
  expect(h.root).toBeNull();
  expect(h.props.onCancel).toHaveBeenCalledTimes(1);
  expect(h.props.onConfirm).not.toHaveBeenCalled();
});
it('clears and closes on background and cannot resume authentication on foreground', () => {
  const h = fixture();
  h.lifecycle('inactive');
  h.lifecycle('active');
  expect(h.props.inputRef.current?.clear).toHaveBeenCalledTimes(1);
  expect(h.props.onCancel).toHaveBeenCalledTimes(1);
  expect(h.props.onConfirm).not.toHaveBeenCalled();
});
it.each([false, true])('retires an expired review instead of retaining a usable credential (busy=%s)', busy => {
  const h = fixture({ busy, expiresAtUnixMs: Date.now() + 1000 });
  jest.advanceTimersByTime(1000);
  expect(h.props.inputRef.current?.clear).toHaveBeenCalled();
  expect(h.props.onExpire).toHaveBeenCalledTimes(1);
  expect(h.props.onConfirm).not.toHaveBeenCalled();
});
it('keeps errors inside the prompt and prevents dismissing an ongoing signature', () => {
  const h = fixture({ busy: true, busyLabel: 'Submitting…', hasValue: true, error: 'Incorrect passphrase' });
  expect(h.nodes.some(node => node.props.children === 'Incorrect passphrase')).toBe(true);
  expect(h.nodes.find(node => node.type === Button && node.props.label === 'Submitting…')?.props).toMatchObject({
    loading: true, disabled: true,
  });
  expect(h.root?.props.closeDisabled).toBe(true);
  (h.root?.props.onClose as () => void)();
  expect(h.props.onCancel).not.toHaveBeenCalled();
  expect(h.nodes.filter(node => node.type === Button).every(node => node.props.disabled)).toBe(true);
});
it('removes listeners, cancels the expiry timer and clears credentials on unmount', () => {
  const h = fixture({ expiresAtUnixMs: Date.now() + 1000 });
  mockCleanup?.();
  mockCleanup = undefined;
  jest.advanceTimersByTime(1000);
  expect(h.remove).toHaveBeenCalledTimes(1);
  expect(h.props.inputRef.current?.clear).toHaveBeenCalledTimes(1);
  expect(h.props.onExpire).not.toHaveBeenCalled();
});

it('reuses the identical secure field and confirm/cancel controls inside an existing review sheet', () => {
  const h = fixture({ embedded: true, hasValue: true });
  expect(h.nodes.some(node => node.type === BottomSheet)).toBe(false);
  expect(h.nodes.some(node => node.type === PassphraseInput && node.props.allowVisibilityToggle === true && node.props.autoFocus === true)).toBe(true);
  const sign = h.nodes.find(node => node.type === Button && node.props.label === 'Confirm and sign')!;
  expect(sign.props.disabled).toBe(false);
  (sign.props.onPress as () => void)();
  expect(h.props.onConfirm).toHaveBeenCalledTimes(1);
});

it('uses one confirm action, a visibility toggle and header dismissal for wallet verification', () => {
  const h = fixture({ verification: true, confirmLabel: undefined, error: 'Incorrect', hasValue: true });
  expect(h.nodes.filter(node => node.type === Button).map(node => node.props.label)).toEqual(['passphrase.prompt.confirm']);
  expect(h.nodes.find(node => node.type === PassphraseInput)?.props.allowVisibilityToggle).toBe(true);
  expect(h.nodes.find(node => node.props.accessibilityRole === 'alert')?.props.children).toBe('Incorrect');
  (h.root?.props.onClose as () => void)();
  expect(h.props.onCancel).toHaveBeenCalledTimes(1);
  expect(h.props.onConfirm).not.toHaveBeenCalled();
});

it('uses the standard standalone sheet inset without altering embedded authorization layout', () => {
  const standalone = fixture();
  const scroll = standalone.nodes.find(node => node.type === ScrollView) as React.ReactElement<React.ComponentProps<typeof ScrollView>>;
  expect(StyleSheet.flatten(scroll.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 1, minHeight: 0 });
  const content = scroll.props.children as React.ReactElement<React.ComponentProps<typeof import('react-native').View>>;
  expect(StyleSheet.flatten(content.props.style)?.paddingTop).toBe(defaultTheme.spacing.md);
  const embedded = fixture({ embedded: true });
  const root = embedded.root as React.ReactElement<React.ComponentProps<typeof import('react-native').View>>;
  expect(embedded.nodes.some(node => node.type === BottomSheet)).toBe(false);
  expect(StyleSheet.flatten(root.props.style)?.paddingTop).toBe(defaultTheme.spacing.lg);
});
