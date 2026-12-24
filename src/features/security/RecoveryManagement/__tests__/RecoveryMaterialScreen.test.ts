import React from 'react';
import { AppState, StyleSheet, TextInput, type AppStateStatus } from 'react-native';
import { Path } from 'react-native-svg';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { SettingsSubpage } from '../../../settings/SettingsSubpage';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { RecoveryMaterialScreen } from '../RecoveryMaterialScreen';
import {
  recoverySigners,
  revealRecoveryMaterial,
  type RecoveryManagementDependencies,
} from '@capabilities/application-security/recoveryManagement';
const qrEncoder = jest.requireActual<typeof import('qrcode')>('qrcode');
const mockRefs: { current: unknown }[] = [];
const mockStates: unknown[] = [];
let mockRefIndex = 0,
  mockStateIndex = 0,
  mockEffectIndex = 0;
const mockEffects: (() => (() => void) | undefined)[] = [];
const signer = { id: 'signer', publicKey: 'public-identity', envelopeJson: 'protected-envelope' };
let mockSigners = [signer];
let mockHideAddresses = false;
const phrase = 'fixture simple words, not a real recovery phrase';
const detailsPassphrase = 'fixture additional passphrase only';
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useRef: (initial: unknown) => {
    const index = mockRefIndex++;
    return (mockRefs[index] ??= { current: initial });
  },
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
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => (() => void) | undefined) => {
    mockEffects[mockEffectIndex++] = effect;
  },
}));
jest.mock('@ui/components', () => ({ Screen: () => null, Button: () => null }));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: () => null,
  Path: () => null,
  Rect: () => null,
}));
jest.mock('@ui/components/PassphrasePrompt/PassphrasePrompt', () => ({ PassphrasePrompt: () => null }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../../locale', () => ({
  useLocalization: () => ({
    t: (key: string) => key,
    displayPreferences: { discreetHome: mockHideAddresses },
  }),
}));
jest.mock('@capabilities/application-security/recoveryManagement', () => ({
  recoverySigners: jest.fn(() => mockSigners),
  revealRecoveryMaterial: jest.fn(),
}));

function setup() {
  const output = { clear: jest.fn(), setNativeProps: jest.fn() };
  const details = { clear: jest.fn(), setNativeProps: jest.fn() };
  const qr = { setNativeProps: jest.fn() };
  const attached = new Set<unknown>();
  const input = { consume: jest.fn((): string | undefined => 'fresh-passphrase'), clear: jest.fn() };
  const clipboard = { copy: jest.fn(async () => undefined), clear: jest.fn() };
  const lease = { ready: Promise.resolve(true), canShow: jest.fn(async () => true), release: jest.fn() };
  let interrupt: (() => void) | undefined;
  const startCaptureProtection = jest.fn((onInterrupted: () => void) => {
    interrupt = onInterrupted;
    return lease;
  });
  const props = {
    dependencies: { assertCurrent: jest.fn() } as unknown as RecoveryManagementDependencies,
    account: { id: 'a', address: 'public-account-address', label: 'Account A', hidden: false },
    active: true,
    clipboard,
    startCaptureProtection,
    onBack: jest.fn(),
  };
  function render(overrides?: Partial<typeof props>) {
    mockRefIndex = mockStateIndex = mockEffectIndex = 0;
    const root = RecoveryMaterialScreen({ ...props, ...overrides });
    const actions = new Map<string, () => void>();
    let prompt!: React.ComponentProps<typeof PassphrasePrompt>;
    let identity: React.ComponentProps<typeof AccountIdentity> | undefined;
    let material: React.ComponentProps<typeof TextInput> | undefined;
    const mounted = new Set<unknown>();
    function visit(node: React.ReactNode) {
      if (
        !React.isValidElement<{
          label?: string;
          accessibilityLabel?: string;
          onPress?: () => void;
          ref?: (instance: unknown) => void;
          children?: React.ReactNode;
        }>(node)
      )
        return;
      if (node.props.label && node.props.onPress) actions.set(node.props.label, node.props.onPress);
      if (node.type === PassphrasePrompt) prompt = node.props as React.ComponentProps<typeof PassphrasePrompt>;
      if (node.type === AccountIdentity) identity = node.props as React.ComponentProps<typeof AccountIdentity>;
      if (node.type === TextInput && node.props.accessibilityLabel === 'recovery.phrase') {
        material = node.props as React.ComponentProps<typeof TextInput>;
      }
      const target =
        node.type === Path
          ? qr
          : node.type === TextInput
            ? node.props.accessibilityLabel === 'recovery.details'
              ? details
              : output
            : undefined;
      if (target) {
        mounted.add(target);
        if (!attached.has(target)) node.props.ref?.(target);
      }
      React.Children.forEach(node.props.children, visit);
    }
    visit(root);
    attached.clear();
    for (const target of mounted) attached.add(target);
    mockEffects[0]?.();
    return { root, show: actions.get('recovery.reveal')!, prompt, actions, identity, material };
  }
  const initial = render();
  mockRefs[0].current = input;
  const cleanup = mockEffects[1]?.();
  async function open() {
    await render().show();
    return render().prompt;
  }
  return {
    ...initial,
    output,
    details,
    qr,
    input,
    clipboard,
    lease,
    startCaptureProtection,
    interrupt: () => interrupt?.(),
    cleanup,
    open,
    render,
  };
}
beforeEach(() => {
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.useFakeTimers();
  mockRefs.length = mockStates.length = 0;
  mockSigners = [signer];
  mockHideAddresses = false;
  jest.mocked(revealRecoveryMaterial).mockReset();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});
it('has no inline password or private output, and cancel retires the password before any reveal', async () => {
  const h = setup();
  expect(h.prompt.visible).toBe(false);
  expect(JSON.stringify(h.root)).toContain('Account A');
  expect(JSON.stringify(h.root)).not.toContain('recovery.hide');
  const prompt = await h.open();
  expect(prompt.visible).toBe(true);
  expect(h.input.consume).not.toHaveBeenCalled();
  expect(revealRecoveryMaterial).not.toHaveBeenCalled();
  h.input.clear.mockClear();
  prompt.onCancel();
  await prompt.onConfirm();
  expect(h.input.clear).toHaveBeenCalled();
  expect(h.input.consume).not.toHaveBeenCalled();
  expect(h.render().prompt.visible).toBe(false);
  expect(revealRecoveryMaterial).not.toHaveBeenCalled();
  h.cleanup?.();
});
it.each(['account', 'signer', 'envelope'] as const)(
  'does not transfer open authorization to a changed %s',
  async change => {
    const h = setup();
    const prompt = await h.open();
    if (change === 'account')
      h.render({ account: { id: 'other', address: 'other-public-address', label: 'Other', hidden: false } });
    else if (change === 'signer') mockSigners = [{ ...signer, id: 'different-signer' }];
    else mockSigners = [{ ...signer, envelopeJson: 'changed-envelope' }];
    await prompt.onConfirm();
    expect(h.input.consume).not.toHaveBeenCalled();
    expect(revealRecoveryMaterial).not.toHaveBeenCalled();
    h.cleanup?.();
  },
);
it('requires a fresh Reveal action when the previously available signer was removed', async () => {
  const h = setup();
  const retired = await h.open();
  mockSigners = [{ ...signer, id: 'remaining-signer' }];
  await retired.onConfirm();
  expect(revealRecoveryMaterial).not.toHaveBeenCalled();
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'secret', secret: 'fixture-secret' });
  await (await h.open()).onConfirm();
  expect(revealRecoveryMaterial).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ signerId: 'remaining-signer' }),
  );
  h.cleanup?.();
});
it('presents transient output outside React props and destroys it at the 60-second deadline', async () => {
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'mnemonic', mnemonic: 'private recovery words' });
  const h = setup();
  await (await h.open()).onConfirm();
  expect(revealRecoveryMaterial).toHaveBeenCalledWith(expect.anything(), {
    accountId: 'a',
    signerId: 'signer',
    passphrase: 'fresh-passphrase',
    signal: expect.any(AbortSignal),
  });
  h.render();
  expect(h.output.setNativeProps).toHaveBeenCalledWith({ text: 'private recovery words' });
  expect(JSON.stringify(h.render().root)).not.toContain('private recovery words');
  expect(h.render().prompt.visible).toBe(false);
  jest.advanceTimersByTime(60_000);
  expect(h.render().actions.has('recovery.copyPhrase')).toBe(false);
  expect(h.output.clear).toHaveBeenCalled();
  expect(h.clipboard.clear).toHaveBeenCalled();
  h.cleanup?.();
});
it('keeps failed verification in the prompt and requires fresh input on retry', async () => {
  jest.mocked(revealRecoveryMaterial).mockRejectedValueOnce(new Error('bad passphrase'));
  const h = setup();
  await (await h.open()).onConfirm();
  const { prompt } = h.render();
  expect(prompt.visible).toBe(true);
  expect(prompt.error).toBe('recovery.error');
  expect(prompt.hasValue).toBe(false);
  expect(h.output.setNativeProps).not.toHaveBeenCalled();
  h.input.consume.mockReturnValueOnce(undefined);
  await prompt.onConfirm();
  expect(revealRecoveryMaterial).toHaveBeenCalledTimes(1);
  expect(h.startCaptureProtection).toHaveBeenCalledTimes(1);
  expect(h.lease.release).not.toHaveBeenCalled();
  h.cleanup?.();
});
it('clears the entered password and shows an error when the signer cannot be reread', async () => {
  const h = setup();
  const prompt = await h.open();
  prompt.onPresenceChange(true);
  h.input.clear.mockClear();
  jest.mocked(recoverySigners).mockImplementationOnce(() => {
    throw new Error('signer-read-failed');
  });

  await prompt.onConfirm();
  expect(h.input.clear).toHaveBeenCalledTimes(1);
  expect(h.input.consume).not.toHaveBeenCalled();
  expect(h.render().prompt).toMatchObject({ visible: true, busy: false, hasValue: false, error: 'recovery.error' });
  expect(revealRecoveryMaterial).not.toHaveBeenCalled();
  h.cleanup?.();
});
it('retires the running request when the same prompt closes and ignores its later callbacks', async () => {
  let finish!: (value: Awaited<ReturnType<typeof revealRecoveryMaterial>>) => void;
  jest.mocked(revealRecoveryMaterial).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  const h = setup();
  const first = await h.open();
  const pending = first.onConfirm();
  await Promise.resolve();
  first.onCancel();
  expect(jest.mocked(revealRecoveryMaterial).mock.calls[0][1].signal.aborted).toBe(true);
  expect(h.render().prompt).toMatchObject({ visible: false, busy: false });

  expect((await h.open()).visible).toBe(true);
  first.onExpire();
  finish({ kind: 'secret', secret: 'fixture-secret' });
  await pending;
  expect(h.render().prompt.visible).toBe(true);
  expect(h.output.setNativeProps).not.toHaveBeenCalled();
  h.cleanup?.();
});
it.each(['unmount', 'background'] as const)('drops late reveal completion on %s', async reason => {
  let change: (next: AppStateStatus) => void = () => undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    change = listener;
    return { remove: jest.fn() };
  });
  let finish!: (value: Awaited<ReturnType<typeof revealRecoveryMaterial>>) => void;
  jest.mocked(revealRecoveryMaterial).mockImplementation(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  const h = setup();
  const pending = (await h.open()).onConfirm();
  await Promise.resolve();
  if (reason === 'unmount') h.cleanup?.();
  else change('inactive');
  expect(jest.mocked(revealRecoveryMaterial).mock.calls[0][1].signal.aborted).toBe(true);
  finish({ kind: 'secret', secret: 'private-secret' });
  await pending;
  expect(h.output.setNativeProps).not.toHaveBeenCalled();
  expect(h.render().actions.has('recovery.copyPhrase')).toBe(false);
});
it('clears plaintext and clipboard immediately on inactive/background', async () => {
  let change: (next: AppStateStatus) => void = () => undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    change = listener;
    return { remove: jest.fn() };
  });
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'secret', secret: 'private-secret' });
  const h = setup();
  await (await h.open()).onConfirm();
  h.render();
  change('inactive');
  expect(h.render().actions.has('recovery.copyPhrase')).toBe(false);
  expect(h.output.clear).toHaveBeenCalled();
  expect(h.clipboard.clear).toHaveBeenCalled();
  h.cleanup?.();
});

it('shows separate recovery details, copies only the raw phrase and generates no QR until asked', async () => {
  const encode = jest.spyOn(qrEncoder, 'create');
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({
    kind: 'mnemonic',
    mnemonic: phrase,
    mnemonicPassphrase: detailsPassphrase,
    index: 0,
    language: 'fixture-language',
  });
  const h = setup();
  expect(h.render().actions.has('recovery.qr.show')).toBe(false);
  await (await h.open()).onConfirm();
  const visible = h.render();
  expect(visible.actions.has('recovery.reveal')).toBe(false);
  expect(h.output.setNativeProps).toHaveBeenLastCalledWith({ text: phrase });
  expect(h.details.setNativeProps).toHaveBeenLastCalledWith({
    text: [
      `recovery.details.mnemonicPassphrase: ${detailsPassphrase}`,
      'accounts.add.import.mnemonicIndex: 0',
      'recovery.details.language: fixture-language',
    ].join('\n'),
  });
  await visible.actions.get('recovery.copyPhrase')!();
  expect(h.clipboard.copy).toHaveBeenCalledWith(phrase);
  expect(encode).not.toHaveBeenCalled();
  expect(h.qr.setNativeProps).not.toHaveBeenCalled();

  await visible.actions.get('recovery.qr.show')!();
  const opened = h.render();
  expect(opened.actions.has('recovery.reveal')).toBe(false);
  expect(encode).toHaveBeenCalledWith(phrase, { errorCorrectionLevel: 'M' });
  expect(h.qr.setNativeProps).toHaveBeenCalledWith({ d: expect.stringMatching(/^M\d+ \d+h\d+v\d+/) });
  const props = JSON.stringify(opened.root);
  expect(props).not.toContain(phrase);
  expect(props).not.toContain(detailsPassphrase);
  expect(props).not.toContain(h.qr.setNativeProps.mock.calls[0][0].d);
  opened.actions.get('recovery.qr.hide')!();
  expect(h.qr.setNativeProps).toHaveBeenLastCalledWith({ d: 'M0 0' });
  expect(h.render().actions.has('recovery.qr.show')).toBe(true);
  expect(h.clipboard.copy).toHaveBeenCalledTimes(1);
  h.cleanup?.();
});

it.each(['background', 'blur', 'deadline', 'back', 'unmount'] as const)(
  'clears the QR, phrase and details on %s',
  async exit => {
    let change: (next: AppStateStatus) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      change = listener;
      return { remove: jest.fn() };
    });
    const encode = jest.spyOn(qrEncoder, 'create');
    jest.mocked(revealRecoveryMaterial).mockResolvedValue({
      kind: 'mnemonic',
      mnemonic: phrase,
      mnemonicPassphrase: detailsPassphrase,
    });
    const h = setup();
    await (await h.open()).onConfirm();
    const showQr = h.render().actions.get('recovery.qr.show')!;
    await showQr();
    const opened = h.render();
    expect(opened.actions.has('recovery.qr.hide')).toBe(true);
    h.clipboard.clear.mockClear();
    if (exit === 'background') change('background');
    if (exit === 'blur') {
      h.render({ active: false });
      h.cleanup?.();
    }
    if (exit === 'deadline') jest.advanceTimersByTime(60_000);
    if (exit === 'back' && opened.root.type === SettingsSubpage) opened.root.props.onBack();
    if (exit === 'unmount') h.cleanup?.();
    expect(h.qr.setNativeProps).toHaveBeenLastCalledWith({ d: 'M0 0' });
    expect(h.output.clear).toHaveBeenCalled();
    expect(h.details.clear).toHaveBeenCalled();
    expect(h.clipboard.clear).toHaveBeenCalledTimes(1);
    await showQr();
    expect(encode).toHaveBeenCalledTimes(1);
    expect(h.render().actions.has('recovery.qr.hide')).toBe(false);
    expect(h.render().actions.has('recovery.copyPhrase')).toBe(false);
  },
);

it('keeps the private-key path unchanged and never offers a recovery phrase QR', async () => {
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'secret', secret: 'fixture private key' });
  const h = setup();
  await (await h.open()).onConfirm();
  const visible = h.render();
  expect(visible.actions.has('recovery.reveal')).toBe(false);
  expect(h.output.setNativeProps).toHaveBeenCalledWith({ text: 'fixture private key' });
  await visible.actions.get('recovery.copy')!();
  expect(h.clipboard.copy).toHaveBeenCalledWith('fixture private key');
  expect(visible.actions.has('recovery.qr.show')).toBe(false);
  expect(h.details.setNativeProps).not.toHaveBeenCalled();
  h.cleanup?.();
});

it('honors address privacy for the account card and signer choices', () => {
  mockHideAddresses = true;
  mockSigners = [signer, { ...signer, id: 'another', publicKey: 'another-public-signer' }];
  const h = setup();
  const { root, identity } = h.render();
  expect(identity).toMatchObject({ name: 'Account A', address: '', showAddress: false });
  expect(React.isValidElement(identity?.avatar) && identity.avatar.type).toBe(AccountAvatarImage);
  // The image still uses a local address-based identicon, but no address is rendered as text.
  const rendered = JSON.stringify(root);
  expect(rendered).not.toContain(signer.publicKey);
  expect(rendered).not.toContain('another-public-signer');
  expect(
    h.render({
      account: { id: 'a', address: 'public-account-address', label: 'public-account-address', hidden: false },
    }).identity?.name,
  ).toBe('accounts.defaultLabel');
  h.cleanup?.();
});

it('replaces Reveal while a phrase is visible and restores it after hiding', async () => {
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'mnemonic', mnemonic: phrase });
  const h = setup();
  expect(h.render().actions.has('recovery.reveal')).toBe(true);
  await (await h.open()).onConfirm();
  const visible = h.render().actions;
  expect(visible.has('recovery.reveal')).toBe(false);
  expect(visible.has('recovery.copyPhrase')).toBe(true);
  visible.get('recovery.hide')!();
  const hidden = h.render().actions;
  expect(hidden.has('recovery.reveal')).toBe(true);
  expect(hidden.has('recovery.hide')).toBe(false);
  expect(hidden.has('recovery.copyPhrase')).toBe(false);
  h.cleanup?.();
});

it('does not reopen a QR or copy after the wallet session has been retired', async () => {
  const encode = jest.spyOn(qrEncoder, 'create');
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'mnemonic', mnemonic: phrase });
  const h = setup();
  await (await h.open()).onConfirm();
  const actions = h.render().actions;
  const dependencies = jest.mocked(revealRecoveryMaterial).mock.calls[0][0];
  jest.mocked(dependencies.assertCurrent).mockImplementation(() => {
    throw new Error('application-session-locked');
  });
  await actions.get('recovery.qr.show')!();
  await actions.get('recovery.copyPhrase')!();
  expect(encode).not.toHaveBeenCalled();
  expect(h.clipboard.copy).not.toHaveBeenCalled();
  expect(h.render().actions.has('recovery.qr.show')).toBe(false);
  h.cleanup?.();
});

it('never mounts the authorization dialog or uses the passphrase before native acknowledgement', async () => {
  let acknowledge!: (result: boolean) => void;
  const h = setup();
  h.lease.ready = new Promise(resolve => {
    acknowledge = resolve;
  });
  const pending = h.render().show();
  expect(h.startCaptureProtection).toHaveBeenCalledTimes(1);
  expect(h.render().prompt.visible).toBe(false);
  expect(h.input.consume).not.toHaveBeenCalled();
  expect(revealRecoveryMaterial).not.toHaveBeenCalled();
  expect(h.render().actions.has('recovery.qr.show')).toBe(false);
  acknowledge(false);
  await pending;
  expect(h.input.consume).not.toHaveBeenCalled();
  expect(h.output.setNativeProps).not.toHaveBeenCalled();
  expect(JSON.stringify(h.render().root)).toContain('recovery.capture.unavailable');
  expect(h.lease.release).toHaveBeenCalledTimes(1);
  h.cleanup?.();
});

it('does not put SDK plaintext in native fields after protection is lost', async () => {
  jest
    .mocked(revealRecoveryMaterial)
    .mockResolvedValue({ kind: 'mnemonic', mnemonic: phrase, mnemonicPassphrase: detailsPassphrase });
  const h = setup();
  h.lease.canShow.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await (await h.open()).onConfirm();
  expect(revealRecoveryMaterial).toHaveBeenCalled();
  expect(h.output.setNativeProps).not.toHaveBeenCalled();
  expect(h.details.setNativeProps).not.toHaveBeenCalled();
  expect(h.render().actions.has('recovery.qr.show')).toBe(false);
  expect(h.lease.release).toHaveBeenCalledTimes(1);
  h.cleanup?.();
});

it('clears an interrupted disclosure before releasing the native shield and requires a new reveal', async () => {
  jest
    .mocked(revealRecoveryMaterial)
    .mockResolvedValue({ kind: 'mnemonic', mnemonic: phrase, mnemonicPassphrase: detailsPassphrase });
  const h = setup();
  await (await h.open()).onConfirm();
  await h.render().actions.get('recovery.qr.show')!();
  const shown = h.render();
  expect(shown.actions.has('recovery.qr.hide')).toBe(true);
  h.interrupt();
  expect(h.output.clear).toHaveBeenCalled();
  expect(h.details.clear).toHaveBeenCalled();
  expect(h.qr.setNativeProps).toHaveBeenLastCalledWith({ d: 'M0 0' });
  expect(h.lease.release).not.toHaveBeenCalled();
  expect(h.render().actions.has('recovery.qr.show')).toBe(false);
  expect(h.lease.release).toHaveBeenCalledTimes(1);
  expect(h.render().actions.has('recovery.qr.hide')).toBe(false);
  expect(h.render().prompt.visible).toBe(false);
  h.cleanup?.();
});

it('drops late native permission to show a QR after capture interruption', async () => {
  let resolveShow!: (allowed: boolean) => void;
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'mnemonic', mnemonic: phrase });
  const h = setup();
  const encode = jest.spyOn(qrEncoder, 'create');
  await (await h.open()).onConfirm();
  h.lease.canShow.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resolveShow = resolve;
      }),
  );
  const pending = h.render().actions.get('recovery.qr.show')!();
  h.interrupt();
  resolveShow(true);
  await pending;
  expect(encode).not.toHaveBeenCalled();
  expect(h.qr.setNativeProps).not.toHaveBeenCalled();
  expect(h.render().actions.has('recovery.qr.show')).toBe(false);
  h.cleanup?.();
});

it('does not present a dialog on an exited page after native protection is acknowledged late', async () => {
  let ack!: (allowed: boolean) => void;
  const h = setup();
  h.lease.ready = new Promise(resolve => {
    ack = resolve;
  });
  const pending = h.render().show();
  const { root, prompt } = h.render();
  expect(prompt.visible).toBe(false);
  if (root.type === SettingsSubpage) root.props.onBack();
  h.render();
  ack(true);
  await pending;
  expect(h.lease.release).toHaveBeenCalledTimes(1);
  expect(h.input.consume).not.toHaveBeenCalled();
  expect(revealRecoveryMaterial).not.toHaveBeenCalled();
  expect(h.render().prompt.visible).toBe(false);
  h.cleanup?.();
});

it.each(['before consumption', 'before disclosure'] as const)(
  'requires fresh verification if the signer changes during the protection check %s',
  async stage => {
    jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'mnemonic', mnemonic: phrase });
    const h = setup();
    const late = stage === 'before disclosure';
    if (late) h.lease.canShow.mockResolvedValueOnce(true);
    h.lease.canShow.mockImplementationOnce(async () => {
      await Promise.resolve();
      mockSigners = late ? [] : [{ ...signer, envelopeJson: 'replacement' }];
      return true;
    });
    await (await h.open()).onConfirm();
    expect(h.input.consume).toHaveBeenCalledTimes(late ? 1 : 0);
    expect(revealRecoveryMaterial).toHaveBeenCalledTimes(late ? 1 : 0);
    expect(h.render().prompt.visible).toBe(false);
    expect(h.output.setNativeProps).not.toHaveBeenCalled();
    expect(h.render().actions.has('recovery.qr.show')).toBe(false);
    expect(h.lease.release).toHaveBeenCalledTimes(1);
    mockSigners = [signer];
    expect((await h.open()).visible).toBe(true);
    h.cleanup?.();
  },
);

it('sizes the mnemonic display to measured native content and resets it on hide', async () => {
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'mnemonic', mnemonic: phrase });
  const h = setup();
  await (await h.open()).onConfirm();
  const material = h.render().material!;
  expect(material.scrollEnabled).toBe(false);
  expect(StyleSheet.flatten(material.style)).toMatchObject({ minHeight: 48, paddingVertical: 8, fontSize: 13, lineHeight: 22 });
  const reportHeight = (height: number) => material.onContentSizeChange?.({
    nativeEvent: { contentSize: { width: 270, height } },
  } as Parameters<NonNullable<typeof material.onContentSizeChange>>[0]);
  reportHeight(82.5);
  expect(StyleSheet.flatten(h.render().material!.style)?.minHeight).toBe(85);
  reportHeight(154);
  expect(StyleSheet.flatten(h.render().material!.style)?.minHeight).toBe(156);
  reportHeight(60);
  expect(StyleSheet.flatten(h.render().material!.style)?.minHeight).toBe(62);
  reportHeight(NaN);
  expect(StyleSheet.flatten(h.render().material!.style)?.minHeight).toBe(62);
  h.render().actions.get('recovery.hide')!();
  expect(h.render().material).toBeUndefined();
  reportHeight(150); // delayed layout event from the removed field
  await (await h.open()).onConfirm();
  expect(StyleSheet.flatten(h.render().material!.style)?.minHeight).toBe(48);
  expect(JSON.stringify(h.render().root)).not.toContain(phrase);
  h.cleanup?.();
});
