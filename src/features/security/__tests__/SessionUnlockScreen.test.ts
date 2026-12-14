import React from 'react';
import { AppState, Pressable, StatusBar, StyleSheet, TextInput, type AppStateStatus, type ViewStyle } from 'react-native';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';

jest.mock('@ui/components/PassphrasePrompt/PassphrasePrompt', () => ({ PassphrasePrompt: () => null }));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));

const react = jest.requireActual<typeof import('react')>('react');
const states: Array<{ current: unknown; set(value: unknown): void }> = [];
const refs: Array<{ current: unknown }> = [];
let si = 0;
let ri = 0;
const effects: React.EffectCallback[] = [];
const appStateListeners = new Set<(state: AppStateStatus) => void>();
let mockStatusBarContent: 'light' | 'dark';
jest.mock('@ui/theme', () => ({ useAppTheme: () => ({ statusBarContent: mockStatusBarContent }) }));

function changeAppState(state: AppStateStatus) {
  AppState.currentState = state;
  appStateListeners.forEach(listener => listener(state));
}

async function runFrame() {
  jest.runOnlyPendingTimers();
  await flush();
}
jest.spyOn(react, 'useState').mockImplementation(((initial: unknown) => {
  const i = si++;
  if (!states[i]) states[i] = { current: initial, set(value) { this.current = value; } };
  return [states[i].current, states[i].set.bind(states[i])];
}) as typeof react.useState);
jest.spyOn(react, 'useRef').mockImplementation(((initial: unknown) => {
  const i = ri++;
  if (!refs[i]) refs[i] = { current: initial };
  return refs[i];
}) as typeof react.useRef);
jest.spyOn(react, 'useMemo').mockImplementation(factory => factory());
jest.spyOn(react, 'useCallback').mockImplementation(callback => callback);
jest.spyOn(react, 'useEffect').mockImplementation((effect: React.EffectCallback) => { effects.push(effect); });

const { SessionUnlockScreen } =
  require('../SessionUnlockScreen/SessionUnlockScreen') as typeof import('../SessionUnlockScreen/SessionUnlockScreen');
type Props = React.ComponentProps<typeof SessionUnlockScreen>;
type NodeProps = {
  children?: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle | ViewStyle[];
};
function nodes(root: React.ReactNode): Array<React.ReactElement<NodeProps>> {
  if (!React.isValidElement<NodeProps>(root)) return [];
  const result = [root];
  React.Children.forEach(root.props.children, child => result.push(...nodes(child)));
  return result;
}
function render(props: Props) {
  si = 0;
  ri = 0;
  return nodes(SessionUnlockScreen(props));
}
function fixture(available = true) {
  let auto = true;
  const props = {
    claimAutomaticUnlock: jest.fn(() => {
      const claimed = auto;
      auto = false;
      return claimed;
    }),
    unlock: jest.fn(async () => undefined),
    cancel: jest.fn(),
    canUseBiometrics: jest.fn(async () => available),
    unlockWithBiometrics: jest.fn(async () => undefined),
  };
  const tree = () => render(props);
  tree();
  const cleanups = effects.slice(0, 2).map(effect => effect());
  return {
    ...props,
    tree,
    cleanup: () => cleanups.forEach(cleanup => cleanup?.()),
    prompt: () => tree().find(node => node.type === PassphrasePrompt)!.props as React.ComponentProps<typeof PassphrasePrompt>,
    press: () => tree().find(node => node.type === Pressable)!.props.onPress!(),
    actionCount: () => tree().filter(node => node.type === Pressable).length,
  };
}
async function flush() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}
beforeEach(() => {
  jest.useFakeTimers();
  mockStatusBarContent = 'dark';
  AppState.currentState = 'active';
  appStateListeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    appStateListeners.add(listener);
    return { remove: () => { appStateListeners.delete(listener); } };
  });
  states.length = 0;
  refs.length = 0;
  effects.length = 0;
});
afterEach(() => { jest.useRealTimers(); });

test.each([
  ['dark', 'dark-content', '#FBFCFB'],
  ['light', 'light-content', '#121212'],
] as const)('lock theme %s uses matching status bar and decorative surface without an inline credential', (status, barStyle, backgroundColor) => {
  mockStatusBarContent = status;
  const f = fixture();
  expect(f.tree().find(n => n.type === AppBrandMark)?.props).toEqual({ variant: 'lock', size: 86 });
  expect(f.tree().find(n => n.type === StatusBar)?.props).toEqual({ barStyle });
  expect(StyleSheet.flatten(f.tree()[0]!.props.style)).toMatchObject({ backgroundColor });
  expect(f.tree().some(n => n.props.children === 'session.lockSubtitle')).toBe(true);
  expect(f.tree().some(n => n.type === TextInput)).toBe(false);
  expect(f.prompt().visible).toBe(false);
  expect(f.canUseBiometrics).not.toHaveBeenCalled(); // No prompt during render.
});

test('the native blur is decorative, sits behind the lock and is optional at cold start', () => {
  const f = fixture();
  const backdrop = React.createElement('LockFixture');
  expect(f.tree().some(node => node.type === backdrop.type)).toBe(false);
  const tree = render({ ...f, backdrop });
  const layer = tree.find(node => React.Children.toArray(node.props.children).some(
    child => React.isValidElement(child) && child.type === backdrop.type,
  ));
  expect(layer?.props).toMatchObject({
    pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants',
  });
  expect(tree.findIndex(node => node.type === backdrop.type)).toBeLessThan(tree.findIndex(node => node.type === AppBrandMark));
});

test('entering an active lock automatically requests one biometric check, and rapid taps do not duplicate it', async () => {
  const f = fixture();
  f.unlockWithBiometrics.mockImplementation(() => new Promise(() => {}));
  await runFrame();
  f.press();
  f.press();
  await flush();
  expect(f.canUseBiometrics).toHaveBeenCalledTimes(1);
  expect(f.unlockWithBiometrics).toHaveBeenCalledTimes(1);
  expect(f.unlockWithBiometrics).toHaveBeenCalledWith('session.biometricReason', 'session.usePassphrase');
  expect(f.unlock).not.toHaveBeenCalled();
  expect(f.prompt().visible).toBe(false);
});

test('unconfigured or unavailable biometrics opens the existing passphrase sheet and consumes before verification', async () => {
  const f = fixture(false);
  await runFrame();
  expect(f.prompt()).toMatchObject({ visible: true, confirmLabel: 'session.unlock', busy: false });
  expect(f.unlockWithBiometrics).not.toHaveBeenCalled();
  const consume = jest.fn(() => 'fixture phrase');
  const clear = jest.fn();
  f.prompt().inputRef.current = { consume, clear };
  f.unlock.mockImplementation(async () => { expect(consume).toHaveBeenCalledTimes(1); });
  f.prompt().onConfirm();
  await flush();
  expect(f.unlock).toHaveBeenCalledWith('fixture phrase');
  expect(states.map(s => s.current)).not.toContain('fixture phrase');
  f.prompt().onCancel();
  expect(clear).toHaveBeenCalled();
  expect(f.prompt().visible).toBe(false);
});
test('closing the automatic passphrase sheet leaves the lock screen until Unlock is tapped', async () => {
  const f = fixture(false);
  await runFrame();
  expect(f.prompt().visible).toBe(true);
  f.prompt().onCancel();
  changeAppState('inactive');
  changeAppState('active');
  await runFrame();
  expect(f.prompt().visible).toBe(false);
  expect(f.canUseBiometrics).toHaveBeenCalledTimes(1);
  f.press();
  await flush();
  expect(f.prompt().visible).toBe(true);
  expect(f.unlock).not.toHaveBeenCalled();
});

test('an inactive lock screen defers its automatic check until foreground', async () => {
  AppState.currentState = 'inactive';
  const f = fixture();
  await runFrame();
  expect(f.canUseBiometrics).not.toHaveBeenCalled();
  changeAppState('active');
  await runFrame();
  expect(f.unlockWithBiometrics).toHaveBeenCalledTimes(1);
});

test('a late availability response from a backgrounded lock cannot open any prompt', async () => {
  const f = fixture();
  let resolve: ((available: boolean) => void) | undefined;
  f.canUseBiometrics.mockImplementationOnce(() => new Promise(complete => { resolve = complete; }));
  await runFrame();
  changeAppState('background');
  resolve?.(true);
  await flush();
  expect(f.unlockWithBiometrics).not.toHaveBeenCalled();
  expect(f.prompt().visible).toBe(false);
});

test('wrong password remains in the shared sheet with a distinct error', async () => {
  const f = fixture(false);
  f.unlock.mockRejectedValueOnce(new Error('wrong passphrase'));
  f.press();
  await flush();
  f.prompt().inputRef.current = { consume: () => 'fixture phrase', clear: jest.fn() };
  f.prompt().onConfirm();
  await flush();
  expect(f.prompt()).toMatchObject({ busy: false, visible: true, error: 'session.failed' });
});

test('a dismissed legacy biometric prompt stays locked and lets the user select password', async () => {
  const f = fixture();
  f.unlockWithBiometrics.mockRejectedValue(new Error('session-auth-failed'));
  await runFrame();
  changeAppState('inactive');
  changeAppState('active');
  await runFrame();
  expect(f.unlockWithBiometrics).toHaveBeenCalledTimes(1);
  expect(f.prompt().visible).toBe(false);
  expect(f.actionCount()).toBe(1);
  f.press();
  await flush();
  expect(f.prompt().visible).toBe(true);
  expect(f.unlock).not.toHaveBeenCalled();
});

test('unmount before capability check resolves never starts a native prompt', async () => {
  const f = fixture();
  jest.runOnlyPendingTimers();
  expect(f.canUseBiometrics).toHaveBeenCalledTimes(1);
  f.cleanup!();
  await flush();
  expect(f.cancel).toHaveBeenCalledTimes(1);
  expect(f.unlockWithBiometrics).not.toHaveBeenCalled();
});
test('a password cancellation retires a pending authorization', async () => {
  const f = fixture(false);
  f.unlock.mockImplementation(() => new Promise(() => {}));
  f.press();
  await flush();
  f.prompt().inputRef.current = { consume: () => 'fixture phrase', clear: jest.fn() };
  f.prompt().onConfirm();
  f.prompt().onCancel(); // The shared sheet uses this callback when AppState loses focus.
  expect(f.cancel).toHaveBeenCalledTimes(1);
  expect(f.prompt().visible).toBe(false);
});

test('manual password choice cancels a pending availability check even after dismissal', async () => {
  const f = fixture();
  let resolve!: (available: boolean) => void;
  f.canUseBiometrics.mockImplementationOnce(() => new Promise(complete => { resolve = complete; }));
  await runFrame();
  expect(f.tree().find(node => node.type === Pressable)?.props).toMatchObject({ disabled: false });
  f.press();
  expect(f.prompt().visible).toBe(true);
  f.prompt().onCancel();
  resolve(true);
  await flush();
  expect(f.unlockWithBiometrics).not.toHaveBeenCalled();
  expect(f.prompt().visible).toBe(false);
});
test('password fallback survives background remount of a still-locked session', async () => {
  const f = fixture();
  f.unlockWithBiometrics.mockRejectedValue(new Error('session-auth-failed'));
  await runFrame();
  expect(f.unlockWithBiometrics).toHaveBeenCalledTimes(1);
  changeAppState('background');
  f.cleanup();
  refs.length = 0;
  states.length = 0;
  effects.length = 0;
  changeAppState('active');
  f.tree();
  effects.slice(0, 2).forEach(effect => effect());
  await runFrame();
  f.press();
  await flush();
  expect(f.unlockWithBiometrics).toHaveBeenCalledTimes(1);
  expect(f.prompt().visible).toBe(true);
});
