import React from 'react';
import { AppIcon } from '@ui/components/AppIcon';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeModules, Platform, StyleSheet, TextInput, type StyleProp, type ViewStyle } from 'react-native';

import { MnemonicBackupVerification, type MnemonicBackupVerificationHandle } from '../MnemonicBackupVerification';
import { SensitiveTextInput } from '../SensitiveTextInput';
import { mnemonicBackupHarness } from './mnemonicBackupHarness';
import { appStatePort, nativeField, nodes, renderForwardRef, SensitiveFlowHarness } from './sensitiveFlowHarness';

jest.mock('../backupCaptureProtection', () => ({
  useBackupCaptureProtection: () => jest.requireActual('@platform/system/recoveryCaptureProtection').startRecoveryCaptureProtection,
}));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: jest.fn(), useRef: jest.fn(), useEffect: jest.fn(), useLayoutEffect: jest.fn(), useCallback: jest.fn(), useImperativeHandle: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn(), useIsFocused: jest.fn() }));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../locale', () => ({ useLocalization: () => ({
  t: (key: string, params?: { position: number }) => params ? `${key}:${params.position}` : key,
}) }));

const mnemonic = 'alpha beta gamma delta epsilon zeta golf hotel india juliet kilo lima';

beforeEach(() => jest.spyOn(Math, 'random').mockReturnValue(0));
afterEach(() => jest.restoreAllMocks());

it('displays the numbered word grid only through native properties, with no plaintext state/props/children', () => {
  const h = mnemonicBackupHarness(jest.fn());
  h.handle.current!.load(mnemonic);
  const root = h.render();
  expect(h.outputs().map(output => output.read())).toEqual(mnemonic.split(' '));
  expect(JSON.stringify(root)).not.toContain('alpha');
  expect(JSON.stringify(h.h.states)).not.toContain('alpha');
  h.handle.current!.clear();
  expect(h.outputs().every(output => output.read() === '')).toBe(true);
  h.render();
  expect(h.outputs()).toHaveLength(0);
  h.close();
});

it('uses new native word cells when changing 24 → 12 → 24 and ignores a delayed detach from the old cells', () => {
  const h = new SensitiveFlowHarness();
  const handle = { current: null as MnemonicBackupVerificationHandle | null };
  const render = () => h.render(() => renderForwardRef(MnemonicBackupVerification, { onVerified: jest.fn() }, handle));
  const mount = (words: string) => {
    handle.current!.load(words);
    const all = nodes(render());
    const keys = all.filter(node => node.key?.startsWith('word-')).map(node => node.key);
    const refs = all.filter(node => node.type === TextInput).map(node =>
      node.props.ref as React.RefCallback<ReturnType<typeof nativeField>>);
    const inputs = refs.map(ref => { const value = nativeField(); ref(value); return value; });
    return { keys, refs, inputs };
  };

  render();
  const phrase24 = mnemonic + ' ' + mnemonic;
  const first = mount(phrase24);
  const shorter = mount(mnemonic);
  const again = mount(phrase24);
  expect(first.keys).toHaveLength(24);
  expect(shorter.keys).toHaveLength(12);
  expect(again.keys).toHaveLength(24);
  expect(new Set([...first.keys, ...shorter.keys, ...again.keys]).size).toBe(60);
  shorter.refs.forEach(ref => ref(null));
  first.refs.forEach(ref => ref(null));
  shorter.refs.forEach(ref => ref(nativeField())); // Late attachments cannot replace current field ownership.
  expect(again.inputs.map(input => input.read())).toEqual(phrase24.split(' '));
  expect([...shorter.inputs, ...first.inputs].every(input => input.read() === '')).toBe(true);
  handle.current!.clear();
  expect(again.inputs.every(input => input.read() === '')).toBe(true);
  h.unmount();
});

it('warns before displaying recovery words, but not while the words are hidden for verification', () => {
  const h = mnemonicBackupHarness(jest.fn());
  const warning = (tree: ReturnType<typeof h.render>) =>
    nodes(tree).findIndex(node => node.props.children === 'backup.verify.captureWarning');
  expect(warning(h.render())).toBe(-1);
  h.handle.current!.load(mnemonic);
  const phrase = h.render();
  expect(warning(phrase)).toBeGreaterThanOrEqual(0);
  expect(warning(phrase)).toBeLessThan(nodes(phrase).findIndex(node => node.type === TextInput));
  h.press('backup.verify.start');
  expect(warning(h.render())).toBe(-1);
  h.press('backup.verify.showPhrase');
  expect(warning(h.render())).toBeGreaterThanOrEqual(0);
  h.close();
});

it('groups the two safety notes and uses equally sized actions only on the phrase screen', () => {
  const later = jest.fn();
  const h = mnemonicBackupHarness(jest.fn(), undefined, 'account', { onVerifyLater: later });
  h.handle.current!.load(mnemonic);
  const root = h.render();
  const card = nodes(root).find(node => {
    const labels = nodes(node).map(child => child.props.children);
    return labels.includes('backup.verify.captureWarning') && labels.includes('backup.verify.presentationHint') &&
      nodes(node).some(child => child.type === AppIcon && child.props.name === 'cameraOff') &&
      nodes(node).every(child => child.type !== TextInput);
  });
  expect(card).toBeDefined();
  const actions = nodes(root).filter(node => node.type === NativeButton);
  expect(actions.map(node => [node.props.label, node.props.appearance, node.props.size, node.props.variant])).toEqual([
    ['backup.verify.start', 'interface-flow', 'lg', 'primary'],
    ['accounts.backup.later', 'interface-flow', 'lg', 'secondary'],
  ]);
  h.press('accounts.backup.later');
  expect(later).toHaveBeenCalledTimes(1);
  h.press('backup.verify.start');
  expect(nodes(h.render()).some(node => node.props.label === 'accounts.backup.later')).toBe(false);
  h.close();
});

it('uses a bordered account phrase grid and one form card without changing the protected word fields', () => {
  const h = mnemonicBackupHarness(jest.fn(), undefined, 'account');
  h.handle.current!.load(mnemonic);
  const phrase = h.render();
  const grid = nodes(phrase).find(node => {
    const style = StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
    return style?.marginHorizontal === 16 && style?.flexWrap === 'wrap';
  });
  expect(grid).toBeDefined();
  expect(StyleSheet.flatten(grid?.props.style as StyleProp<ViewStyle>)).toMatchObject({ borderWidth: StyleSheet.hairlineWidth });
  const fields = nodes(grid!).filter(node => node.type === TextInput);
  expect(fields.map(field => field.props.accessibilityLabel)).toEqual(
    Array.from({ length: 12 }, (_, index) => `backup.verify.wordAccessibilityLabel:${index + 1}`),
  );
  expect(fields.every(field => field.props.autoComplete === 'off' && field.props.importantForAutofill === 'no')).toBe(true);
  expect(JSON.stringify(phrase)).not.toContain('alpha');
  expect(nodes(phrase).filter(node => node.type === AppIcon && node.props.name === 'cameraOff')).toHaveLength(1);

  h.press('backup.verify.start');
  const challenge = h.render();
  expect(nodes(challenge).some(node => node.type === AppIcon && node.props.name === 'cameraOff')).toBe(false);
  const form = nodes(challenge).find(node => {
    const style = StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
    return style?.marginHorizontal === 16 && style?.borderWidth === StyleSheet.hairlineWidth;
  });
  expect(form).toBeDefined();
  const formNodes = nodes(form!);
  expect(formNodes.some(node => node.props.children === 'backup.verify.title')).toBe(true);
  expect(formNodes.some(node => node.props.children === 'backup.verify.body')).toBe(true);
  const inputs = formNodes.filter(node => node.type === SensitiveTextInput);
  expect(inputs.map(node => node.props.accessibilityLabel)).toEqual(
    [1, 2, 3].map(position => `backup.verify.wordAccessibilityLabel:${position}`),
  );
  expect(inputs.every(node => node.props.autoComplete === 'off' && node.props.value === undefined)).toBe(true);
  expect(formNodes.some(node => node.props.children === 'backup.verify.showPhrase')).toBe(false);
  expect(nodes(challenge).some(node => node.props.label === 'backup.verify.submit')).toBe(true);
  h.close();
});

it('preserves two correct answers while correcting a wrong word and consumes all answers before completion', async () => {
  const onVerified = jest.fn(async () => {
    expect(h.fields().every(field => field.native.read() === '' && field.handle.current!.read() === '')).toBe(true);
    expect(h.h.refs.some(ref => ref.current === mnemonic)).toBe(false);
  });
  const h = mnemonicBackupHarness(onVerified);
  h.handle.current!.load(mnemonic);
  h.render();
  h.press('backup.verify.start');
  h.render();
  h.fields().forEach((field, i) => field.type([' ALPHA ', 'wrong', 'Gamma'][i]));
  h.render();
  await h.press('backup.verify.submit');
  const failed = h.render();
  expect(onVerified).not.toHaveBeenCalled();
  expect(h.fields().map(field => field.native.read())).toEqual([' ALPHA ', 'wrong', 'Gamma']);
  expect(nodes(failed).some(node => node.props.accessibilityRole === 'alert')).toBe(true);
  const labels = nodes(failed).map(node => node.props.accessibilityLabel).filter(Boolean).join(' ');
  expect(labels).not.toMatch(/alpha|beta|gamma/i);
  expect(JSON.stringify(h.h.states)).not.toMatch(/alpha|wrong|gamma/i);
  h.fields()[1].type('beta');
  const corrected = h.render();
  expect(nodes(corrected).some(node => node.props.accessibilityRole === 'alert')).toBe(false);
  await h.press('backup.verify.submit');
  expect(onVerified).toHaveBeenCalledTimes(1);
  h.close();
});

it('clears answers on return to phrase, resamples and keeps completion failure retryable', async () => {
  const onVerified = jest.fn().mockRejectedValueOnce(new Error('default-persistence-failed')).mockResolvedValue(undefined);
  const h = mnemonicBackupHarness(onVerified);
  h.handle.current!.load(mnemonic);
  h.render();
  h.press('backup.verify.start');
  h.render();
  const oldFields = [...h.fields()];
  oldFields.forEach(field => field.type('wrong'));
  h.press('backup.verify.showPhrase');
  h.render();
  expect(oldFields.every(field => field.native.read() === '')).toBe(true);
  expect(h.outputs().map(output => output.read())).toEqual(mnemonic.split(' '));
  jest.mocked(Math.random).mockReturnValue(0.9);
  h.press('backup.verify.start'); h.render();
  expect(nodes(h.root()).flatMap(node => typeof node.props.accessibilityLabel === 'string'
    ? [node.props.accessibilityLabel] : [])).toEqual([
    'backup.verify.wordAccessibilityLabel:1',
    'backup.verify.wordAccessibilityLabel:11',
    'backup.verify.wordAccessibilityLabel:12',
  ]);
  h.fields().forEach((field, i) => field.type(['alpha', 'kilo', 'lima'][i])); h.render();
  await expect(h.press('backup.verify.submit')).rejects.toThrow('default-persistence-failed');
  h.render();
  expect(h.fields()).toHaveLength(0);
  expect(h.outputs()).toHaveLength(0);
  expect(h.h.refs.some(ref => ref.current === mnemonic)).toBe(false);
  jest.mocked(Math.random).mockReturnValue(0);
  h.handle.current!.load(mnemonic);
  h.render();
  await h.verify();
  expect(onVerified).toHaveBeenCalledTimes(2);
  h.close();
});

it('prevents synchronous duplicate completion and ignores its settlement after clear/unmount', async () => {
  let resolve!: () => void;
  const onVerified = jest.fn(() => new Promise<void>(done => { resolve = done; }));
  const h = mnemonicBackupHarness(onVerified);
  h.handle.current!.load(mnemonic);
  h.render();
  h.press('backup.verify.start'); h.render();
  h.fields().forEach((field, i) => field.type(['alpha', 'beta', 'gamma'][i])); h.render();
  const pending = h.press('backup.verify.submit');
  h.press('backup.verify.submit');
  expect(onVerified).toHaveBeenCalledTimes(1);
  h.handle.current!.clear();
  h.close();
  const before = JSON.stringify(h.h.states);
  resolve();
  await pending;
  expect(JSON.stringify(h.h.states)).toBe(before);
  expect(h.fields().every(field => field.native.read() === '')).toBe(true);
});

it('replaces a same-length phrase through native fields and rejects callbacks from its old presentation', () => {
  const h = mnemonicBackupHarness(jest.fn());
  h.handle.current!.load(mnemonic); h.render();
  const oldStart = nodes(h.root()).find(node => node.props.label === 'backup.verify.start')!.props.onPress as () => void;
  const replacement = mnemonic.split(' ').reverse().join(' ');
  h.handle.current!.load(replacement); h.render();
  oldStart(); h.render();
  expect(h.fields()).toHaveLength(0);
  expect(h.outputs().map(output => output.read())).toEqual(replacement.split(' '));
  h.press('backup.verify.start'); h.render();
  expect(h.fields()).toHaveLength(3);
  h.close();
});

describe('Android mnemonic screen capture protection', () => {
  const native = NativeModules as Record<string, unknown>;
  const original = native.ScreenCaptureProtection;
  const platform = Object.getOwnPropertyDescriptor(Platform, 'OS')!;
  const settle = async () => { for (let i = 0; i < 32; i += 1) await Promise.resolve(); };

  beforeEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' }));
  afterEach(() => {
    if (original === undefined) delete native.ScreenCaptureProtection;
    else native.ScreenCaptureProtection = original;
    Object.defineProperty(Platform, 'OS', platform);
  });

  it('does not display until the native protection lease and live check acknowledge, keeps protection through verification, clears before release', async () => {
    let acknowledge!: (value: boolean) => void;
    const start = jest.fn(() => new Promise<boolean>(resolve => { acknowledge = resolve; }));
    const check = jest.fn(async () => true);
    const stop = jest.fn();
    native.ScreenCaptureProtection = {
      startRecoveryCaptureProtection: start,
      isRecoveryCaptureProtected: check,
      stopRecoveryCaptureProtection: stop,
    };
    const h = mnemonicBackupHarness(jest.fn());
    h.handle.current!.load(mnemonic);
    h.render();
    expect(h.outputs()).toHaveLength(0);
    await settle();
    expect(start).toHaveBeenCalledTimes(1);
    acknowledge(true);
    await settle();
    h.render();
    expect(check).toHaveBeenCalledTimes(1);
    expect(h.outputs().map(field => field.read())).toEqual(mnemonic.split(' '));
    h.press('backup.verify.start');
    h.render();
    expect(stop).not.toHaveBeenCalled();
    h.press('backup.verify.showPhrase');
    await settle();
    h.render();
    expect(h.outputs().map(field => field.read())).toEqual(mnemonic.split(' '));
    const words = h.outputs();
    stop.mockImplementation(() => { expect(words.every(field => field.read() === '')).toBe(true); });
    h.handle.current!.clear();
    expect(stop).toHaveBeenCalledTimes(1);
    h.close();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('fails closed if the native protection lease cannot be verified', async () => {
    const stop = jest.fn();
    native.ScreenCaptureProtection = {
      startRecoveryCaptureProtection: jest.fn(async () => true),
      isRecoveryCaptureProtected: jest.fn(async () => false),
      stopRecoveryCaptureProtection: stop,
    };
    const h = mnemonicBackupHarness(jest.fn());
    h.handle.current!.load(mnemonic);
    await settle();
    const root = h.render();
    expect(h.outputs()).toHaveLength(0);
    expect(nodes(root).some(node => node.props.children === 'recovery.capture.unavailable')).toBe(true);
    expect(stop).toHaveBeenCalledTimes(1);
    h.close();
  });

  it('clears the words on actual background, ignores late acknowledgments, and retires only the current lease', async () => {
    const lifecycle = appStatePort();
    let acknowledge!: (value: boolean) => void;
    const stop = jest.fn();
    native.ScreenCaptureProtection = {
      startRecoveryCaptureProtection: jest.fn(() => new Promise<boolean>(resolve => { acknowledge = resolve; })),
      isRecoveryCaptureProtected: jest.fn(async () => true),
      stopRecoveryCaptureProtection: stop,
    };
    const h = mnemonicBackupHarness(jest.fn());
    h.handle.current!.load(mnemonic);
    await settle();
    lifecycle.change('background');
    acknowledge(true);
    await settle();
    h.render();
    expect(h.outputs()).toHaveLength(0);
    expect(stop).toHaveBeenCalledTimes(1);
    h.close();
    lifecycle.close();
  });
});
