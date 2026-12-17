jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
import React from 'react';
import { AppSwitch } from '@ui/components/AppSwitch';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { BottomSheet } from '@ui/components';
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
  const settings: SecuritySettings = {
    subscribe: jest.fn(),
    getSnapshot: () => saved,
    supportsReviewedSigningEnrollment: () => supportsSigning,
    isReviewedSigningCurrent: async () => false,
    requiresPassphrase: () => requiresPassphrase,
    update,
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
      warning: nodes.find(n => n.type === BottomSheet)?.props,
    };
  }
  render();
  mockRefs[0].current = input;
  const cleanups = mockEffects.map(effect => effect());
  function changeAndOpen() {
    render().toggle('security.settings.biometric')!.onValueChange!(false);
    const changed = render();
    expect(changed.save?.disabled).toBe(false);
    expect(changed.prompt.visible).toBe(false);
    changed.save!.onPress!();
    return render().prompt;
  }
  return { input, update, render, settings, changeAndOpen, lifecycle, cleanup: () => cleanups.forEach(fn => fn?.()) };
}

beforeEach(() => {
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  mockRefs.length = mockStates.length = 0;
});
afterEach(() => jest.restoreAllMocks());

it('opens password only from Save; cancel preserves the exact unsaved edits and retires the old action', async () => {
  const h = setup();
  expect(h.render().save).toBeUndefined();
  expect(h.render().nodes.some(n => n.props.title === 'recovery.change')).toBe(true);
  expect(h.render().nodes.some(n => n.props.label?.startsWith('recovery.title'))).toBe(false);
  const opened = h.changeAndOpen();
  expect(opened.visible).toBe(true);
  expect(h.update).not.toHaveBeenCalled();
  expect(h.input.consume).not.toHaveBeenCalled();
  opened.onPresenceChange(true);
  h.input.clear.mockClear();
  opened.onCancel();
  await opened.onConfirm();
  const after = h.render();
  expect(after.prompt).toMatchObject({ visible: false, hasValue: false });
  expect(after.toggle('security.settings.biometric')?.value).toBe(false);
  expect(after.save?.disabled).toBe(false);
  expect(h.input.clear).toHaveBeenCalled();
  expect(h.update).not.toHaveBeenCalled();

  after.save!.onPress!();
  h.input.consume.mockReturnValueOnce('fresh-test-password');
  await h.render().prompt.onConfirm();
  expect(h.update).toHaveBeenCalledWith({ biometricUnlock: false }, 'fresh-test-password', expect.any(AbortSignal));
  expect(h.render().prompt.visible).toBe(false);
  h.cleanup();
});

it('keeps failure in the prompt and permits retry only with a new wallet password', async () => {
  const h = setup();
  h.update.mockRejectedValueOnce(new Error('bad password'));
  const prompt = h.changeAndOpen();
  prompt.onPresenceChange(true);
  h.input.consume.mockImplementationOnce(() => {
    prompt.onPresenceChange(false);
    return 'wrong-test-password';
  });
  await prompt.onConfirm();
  expect(h.render().prompt).toMatchObject({ visible: true, hasValue: false, error: 'security.settings.error' });
  await h.render().prompt.onConfirm();
  expect(h.update).toHaveBeenCalledTimes(1);
  h.input.consume.mockReturnValueOnce('second-test-password');
  await h.render().prompt.onConfirm();
  expect(h.update).toHaveBeenLastCalledWith(
    { biometricUnlock: false },
    'second-test-password',
    expect.any(AbortSignal),
  );
  expect(h.render().prompt.visible).toBe(false);
  h.cleanup();
});

it('cancels a running save when its prompt closes and preserves the unsaved draft on late completion', async () => {
  const h = setup();
  let finish!: () => void;
  h.update.mockImplementationOnce(() => new Promise(resolve => {
    finish = resolve;
  }));
  const first = h.changeAndOpen();
  h.input.consume.mockReturnValueOnce('fresh-test-password');
  const pending = first.onConfirm();
  first.onCancel();
  expect(h.update.mock.calls[0][2].aborted).toBe(true);
  const cancelled = h.render();
  expect(cancelled.prompt).toMatchObject({ visible: false, busy: false });
  expect(cancelled.toggle('security.settings.biometric')?.value).toBe(false);
  expect(cancelled.save?.disabled).toBe(false);

  cancelled.save!.onPress!();
  first.onExpire();
  finish();
  await pending;
  const reopened = h.render();
  expect(reopened.prompt.visible).toBe(true);
  expect(reopened.toggle('security.settings.biometric')?.value).toBe(false);
  expect(h.update).toHaveBeenCalledTimes(1);
  h.cleanup();
});

it.each(['inactive', 'unmount'] as const)(
  'clears transient credentials and cancels an outstanding save on %s',
  async reason => {
    const h = setup();
    let finish!: () => void;
    h.update.mockImplementation(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    );
    const prompt = h.changeAndOpen();
    h.input.consume.mockReturnValueOnce('transient-test-credential');
    const pending = prompt.onConfirm();
    const signal = h.update.mock.calls[0][2];
    expect(JSON.stringify(h.render().root)).not.toContain('transient-test-credential');
    if (reason === 'inactive') h.lifecycle('inactive');
    else h.cleanup();
    expect(signal.aborted).toBe(true);
    expect(h.input.clear).toHaveBeenCalled();
    finish();
    await pending;
  },
);

it('revokes an old prompt on route blur before cleanup and skips verification when not required', async () => {
  const protectedWallet = setup();
  const prompt = protectedWallet.changeAndOpen();
  protectedWallet.render({ active: false });
  await prompt.onConfirm();
  expect(protectedWallet.input.consume).not.toHaveBeenCalled();
  expect(protectedWallet.update).not.toHaveBeenCalled();
  protectedWallet.cleanup();
  mockRefs.length = mockStates.length = 0;

  const unprotectedWallet = setup({ requiresPassphrase: false });
  expect(unprotectedWallet.changeAndOpen().visible).toBe(false);
  expect(unprotectedWallet.update).toHaveBeenCalledWith({ biometricUnlock: false }, '', expect.any(AbortSignal));
  expect(unprotectedWallet.input.consume).not.toHaveBeenCalled();
  unprotectedWallet.cleanup();
});

it('requires the existing capture warning before prompting for a password', () => {
  const platform = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  try {
    const h = setup({ developerMode: true });
    h.render().toggle('security.settings.capture')!.onValueChange!(false);
    const warning = h.render();
    expect(warning.warning?.visible).toBe(true);
    expect(warning.prompt.visible).toBe(false);
    expect(warning.save).toBeUndefined();
    warning.nodes.find(n => n.props.label === 'security.settings.allowCapture')!.props.onPress!();
    const accepted = h.render();
    expect(accepted.warning?.visible).toBe(false);
    accepted.save!.onPress!();
    expect(h.render().prompt.visible).toBe(true);
    expect(h.update).not.toHaveBeenCalled();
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
