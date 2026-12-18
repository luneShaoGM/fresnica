jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
import React from 'react';
import { AppSwitch } from '@ui/components/AppSwitch';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { BottomSheet } from '@ui/components';
import { SelectField } from '@ui/components/SelectField';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { SecuritySettingsScreen } from '../SecuritySettingsScreen';
import {
  DEFAULT_SECURITY_PREFERENCES,
  type SecuritySettings,
} from '@capabilities/application-security/securitySettings';

const mockRefs: Array<{ current: unknown }> = [];
const mockStates: unknown[] = [];
let mockEffects: Array<() => (() => void) | undefined> = [];
let mockStateIndex = 0,
  mockRefIndex = 0;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => {
    const index = mockStateIndex++;
    if (!(index in mockStates)) mockStates[index] = initial;
    return [
      mockStates[index],
      (value: unknown) => {
        mockStates[index] = typeof value === 'function' ? value(mockStates[index]) : value;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = mockRefIndex++;
    return (mockRefs[index] ??= { current: initial });
  },
  useCallback: (callback: unknown) => callback,
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
  useEffect: (effect: () => (() => void) | undefined) => {
    mockEffects.push(effect);
  },
}));
jest.mock('@ui/components', () => ({ BottomSheet: () => null, Button: () => null, ListRow: () => null }));
jest.mock('@ui/components/PassphrasePrompt/PassphrasePrompt', () => ({ PassphrasePrompt: () => null }));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});

type NodeProps = {
  children?: React.ReactNode;
  label?: string;
  title?: string;
  onPress?: () => void;
  disabled?: boolean;
  trailing?: React.ReactElement<React.ComponentProps<typeof AppSwitch>>;
  visible?: boolean;
  onValueChange?: (value: string) => void;
};

function setup({ requiresPassphrase = true, developerMode = false, supportsSigning = false, saved = DEFAULT_SECURITY_PREFERENCES } = {}) {
  let lifecycle!: (state: AppStateStatus) => void;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    lifecycle = listener;
    return { remove: jest.fn() };
  });
  const update = jest
    .fn<ReturnType<SecuritySettings['update']>, Parameters<SecuritySettings['update']>>()
    .mockResolvedValue(undefined);
  const updatePreference = jest.fn<ReturnType<SecuritySettings['updatePreference']>,
    Parameters<SecuritySettings['updatePreference']>>().mockResolvedValue(undefined);
  const settings: SecuritySettings = {
    subscribe: jest.fn(),
    getSnapshot: () => saved,
    supportsReviewedSigningEnrollment: () => supportsSigning,
    isReviewedSigningCurrent: async () => false,
    captureReviewedSigningRotation: async () => undefined,
    requiresPassphrase: () => requiresPassphrase,
    update,
    updatePreference,
    close: jest.fn(),
  };
  const input = {
    consume: jest.fn<string | undefined, []>(),
    clear: jest.fn(),
  };
  const props = { onClose: jest.fn(), onChangePassphrase: jest.fn(), settings, active: true, developerMode };
  function render(overrides?: Partial<typeof props>) {
    mockEffects = [];
    mockStateIndex = mockRefIndex = 0;
    const root = SecuritySettingsScreen({ ...props, ...overrides });
    const nodes: React.ReactElement<NodeProps>[] = [];
    let prompt!: React.ComponentProps<typeof PassphrasePrompt>;
    const visit = (node: React.ReactNode) => {
      if (!React.isValidElement<NodeProps>(node)) return;
      nodes.push(node);
      if (node.type === PassphrasePrompt) prompt = node.props as React.ComponentProps<typeof PassphrasePrompt>;
      React.Children.forEach(node.props.children, visit);
    };
    visit(root);
    return {
      root,
      nodes,
      prompt,
      save: nodes.find(n => n.props.label === 'security.settings.save')?.props,
      toggle: (name: string) => nodes.find(n => n.props.title === name)?.props.trailing?.props,
      confirmation: nodes.find(n => n.type === BottomSheet)?.props,
      timeout: nodes.find(n => n.type === SelectField)?.props,
    };
  }
  render();
  mockRefs[1].current = input;
  const cleanups = mockEffects.map(effect => effect());
  function changeAndOpen() {
    render().toggle('security.settings.biometric')!.onValueChange!(false);
    const changed = render();
    expect(changed.save?.disabled).toBe(false);
    expect(changed.prompt.visible).toBe(false);
    changed.save!.onPress!();
    return render().prompt;
  }
  return { input, update, updatePreference, render, settings, changeAndOpen, lifecycle, cleanup: () => cleanups.forEach(fn => fn?.()) };
}

beforeEach(() => {
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  mockRefs.length = mockStates.length = 0;
});
afterEach(() => jest.restoreAllMocks());

it('changes timeout and disables biometric unlock directly, with no separate save', async () => {
  const h = setup();
  expect(h.render().save).toBeUndefined();
  expect(h.render().nodes.some(n => n.props.title === 'recovery.change')).toBe(true);
  await h.render().timeout!.onValueChange!('60000');
  expect(h.updatePreference).toHaveBeenLastCalledWith({ backgroundTimeoutMs: 60000 }, expect.any(AbortSignal), undefined);
  await h.render().toggle('security.settings.biometric')!.onValueChange!(false);
  expect(h.updatePreference).toHaveBeenLastCalledWith({ biometricUnlock: false }, expect.any(AbortSignal), undefined);
  h.cleanup();
});

it('aborts an outstanding edit when the app backgrounds', async () => {
  const h = setup();
  let finish!: () => void;
  h.updatePreference.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = h.render().timeout!.onValueChange!('60000');
  const signal = h.updatePreference.mock.calls[0][1];
  h.lifecycle('background');
  expect(signal.aborted).toBe(true);
  finish();
  await pending;
  h.cleanup();
});

it.each(['android', 'ios'] as const)('applies capture opt-out immediately only after explicit confirmation on %s', async os => {
  const setting = os === 'ios' ? 'security.settings.captureIOS' : 'security.settings.capture';
  const action = os === 'ios' ? 'security.settings.allowCaptureIOS' : 'security.settings.allowCapture';
  const platform = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  try {
    const h = setup({ developerMode: true });
    h.render().toggle(setting)!.onValueChange!(false);
    const warning = h.render();
    expect(warning.confirmation?.visible).toBe(true);
    expect(warning.nodes.some(n => n.props.children === setting + 'Warning')).toBe(true);
    expect(warning.save).toBeUndefined();
    expect(warning.toggle(setting)?.value).toBe(true);
    const accept = warning.nodes.find(n => n.props.label === action)!.props;
    warning.nodes.find(n => n.props.label === 'common.cancel')!.props.onPress!();
    await accept.onPress!();
    expect(h.updatePreference).not.toHaveBeenCalled();

    h.render().toggle(setting)!.onValueChange!(false);
    await h.render().nodes.find(n => n.props.label === action)!.props.onPress!();
    expect(h.update).not.toHaveBeenCalled();
    expect(h.updatePreference).toHaveBeenCalledTimes(1);
    expect(h.updatePreference).toHaveBeenCalledWith({ screenCaptureProtection: false }, expect.any(AbortSignal), undefined);
    h.cleanup();
  } finally {
    if (platform) Object.defineProperty(Platform, 'OS', platform);
  }
});

it.each([false, true])('labels the iOS setting as recording protection, with Developer Mode %s', developerMode => {
  const platform = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  try {
    const h = setup({ developerMode });
    const ios = h.render();
    expect(ios.toggle('security.settings.captureIOS')).toMatchObject({ value: true, disabled: !developerMode });
    expect(ios.toggle('security.settings.capture')).toBeUndefined();
    h.cleanup();
  } finally {
    if (platform) Object.defineProperty(Platform, 'OS', platform);
  }
});

it.each([new Error('wrong password'), Object.assign(new Error('cancelled'), { code: 'user-cancel' })])(
  'lets the same enrollment draft retry after %s without reusing its authorization',
  async failure => {
    const h = setup({ supportsSigning: true });
    h.render().toggle('security.settings.transactionBiometrics')!.onValueChange!(true);
    h.render().save!.onPress!();
    const first = h.render().prompt;
    h.input.consume.mockReturnValueOnce('wrong-or-cancelled');
    h.update.mockRejectedValueOnce(failure);
    await first.onConfirm();
    expect(h.render().prompt.visible).toBe(false);
    expect(h.render().save?.disabled).toBe(false);
    h.render().save!.onPress!();
    expect(h.render().prompt.visible).toBe(true);
    await first.onConfirm();
    expect(h.update).toHaveBeenCalledTimes(1);
    h.input.consume.mockReturnValueOnce('fresh-test-passphrase');
    await h.render().prompt.onConfirm();
    expect(h.update).toHaveBeenLastCalledWith(
      { biometricTransactionSigning: true }, 'fresh-test-passphrase', expect.any(AbortSignal),
      'security.settings.transactionBiometrics',
    );
    h.cleanup();
  },
);

const savedSigningConsent = {
  ...DEFAULT_SECURITY_PREFERENCES,
  biometricTransactionSigning: true,
  reviewedSigningEnrollmentReceipt: 'a'.repeat(64),
};

it('keeps consent On when the receipt is unavailable and lets the user save Off', async () => {
  const h = setup({ supportsSigning: true, saved: savedSigningConsent });
  await Promise.resolve();
  const key = 'security.settings.transactionBiometrics';
  expect(h.render().toggle(key)).toMatchObject({ value: true, disabled: false });
  h.render().toggle(key)!.onValueChange!(false);
  expect(h.render().save?.disabled).toBe(false);
  h.render().save!.onPress!();
  h.input.consume.mockReturnValueOnce('fresh-test-passphrase');
  await h.render().prompt.onConfirm();
  expect(h.update).toHaveBeenCalledWith({ biometricTransactionSigning: false },
    'fresh-test-passphrase', expect.any(AbortSignal));
  h.cleanup();
});

it('allows explicit re-enrollment without a separate off save when signing is unavailable', async () => {
  const h = setup({ supportsSigning: true, saved: savedSigningConsent });
  await Promise.resolve();
  const key = 'security.settings.transactionBiometrics';
  expect(h.render().save).toBeUndefined();
  h.render().toggle(key)!.onValueChange!(false);
  h.render().toggle(key)!.onValueChange!(true);
  expect(h.render().save?.disabled).toBe(false);
  h.render().save!.onPress!();
  h.input.consume.mockReturnValueOnce('fresh-test-passphrase');
  await h.render().prompt.onConfirm();
  expect(h.update).toHaveBeenCalledWith({ biometricTransactionSigning: true },
    'fresh-test-passphrase', expect.any(AbortSignal), 'security.settings.transactionBiometrics');
  h.cleanup();
});

it.each([
  [require('../../../locale/translations/en.json'), 'immediately'],
  [require('../../../locale/translations/zh.json'), '立即生效'],
  [require('../../../locale/translations/zh-TW.json'), '立即生效'],
] as const)('states that capture consent takes effect immediately (dictionary %#)', (messages, timing) => {
  for (const key of ['security.settings.captureWarning', 'security.settings.captureIOSWarning']) {
    expect(messages[key]).toContain(timing);
    expect(messages[key]).not.toMatch(/save|保存|儲存/i);
  }
});
