import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { RecoveryMaterialScreen } from '../RecoveryMaterialScreen';
import {
  recoverySigners,
  revealRecoveryMaterial,
  type RecoveryManagementDependencies,
} from '@capabilities/application-security/recoveryManagement';
const mockRefs: { current: unknown }[] = [];
const mockStates: unknown[] = [];
let mockRefIndex = 0,
  mockStateIndex = 0;
let mockEffect: (() => (() => void) | undefined) | undefined;
const signer = { id: 'signer', publicKey: 'public-identity', envelopeJson: 'protected-envelope' };
let mockSigners = [signer];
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
        mockStates[index] = value;
      },
    ];
  },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => (() => void) | undefined) => {
    mockEffect = effect;
  },
}));
jest.mock('@ui/components', () => ({ Screen: () => null, Button: () => null }));
jest.mock('@ui/components/PassphrasePrompt/PassphrasePrompt', () => ({ PassphrasePrompt: () => null }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@capabilities/application-security/recoveryManagement', () => ({
  recoverySigners: jest.fn(() => mockSigners),
  revealRecoveryMaterial: jest.fn(),
}));

function setup() {
  const output = { clear: jest.fn(), setNativeProps: jest.fn() };
  const input = { consume: jest.fn((): string | undefined => 'fresh-passphrase'), clear: jest.fn() };
  const clipboard = { copy: jest.fn(async () => undefined), clear: jest.fn() };
  const props = {
    dependencies: {} as RecoveryManagementDependencies,
    accountId: 'a',
    accountIdentity: 'Account A',
    active: true,
    clipboard,
    onBack: jest.fn(),
  };
  function render(overrides?: Partial<typeof props>) {
    mockRefIndex = mockStateIndex = 0;
    const root = RecoveryMaterialScreen({ ...props, ...overrides });
    let show!: () => void;
    let prompt!: React.ComponentProps<typeof PassphrasePrompt>;
    function visit(node: React.ReactNode) {
      if (!React.isValidElement<{ label?: string; onPress?: () => void; children?: React.ReactNode }>(node)) return;
      if (node.props.label === 'recovery.reveal') show = node.props.onPress!;
      if (node.type === PassphrasePrompt) prompt = node.props as React.ComponentProps<typeof PassphrasePrompt>;
      React.Children.forEach(node.props.children, visit);
    }
    visit(root);
    return { root, show, prompt };
  }
  const initial = render();
  mockRefs[0].current = input;
  mockRefs[1].current = output;
  const cleanup = mockEffect?.();
  function open() {
    render().show();
    return render().prompt;
  }
  return { ...initial, output, input, clipboard, cleanup, open, render };
}
beforeEach(() => {
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.useFakeTimers();
  mockRefs.length = mockStates.length = 0;
  mockSigners = [signer];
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
  const prompt = h.open();
  expect(prompt.visible).toBe(true);
  expect(prompt.title).toBe('recovery.reveal');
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
    const prompt = h.open();
    if (change === 'account') h.render({ accountId: 'different-account' });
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
  const retired = h.open();
  mockSigners = [{ ...signer, id: 'remaining-signer' }];
  await retired.onConfirm();
  expect(revealRecoveryMaterial).not.toHaveBeenCalled();
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'secret', secret: 'fixture-secret' });
  await h.open().onConfirm();
  expect(revealRecoveryMaterial).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ signerId: 'remaining-signer' }),
  );
  h.cleanup?.();
});
it('presents transient output outside React props and destroys it at the 60-second deadline', async () => {
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'mnemonic', mnemonic: 'private recovery words' });
  const h = setup();
  await h.open().onConfirm();
  expect(revealRecoveryMaterial).toHaveBeenCalledWith(expect.anything(), {
    accountId: 'a',
    signerId: 'signer',
    passphrase: 'fresh-passphrase',
    signal: expect.any(AbortSignal),
  });
  expect(h.output.setNativeProps).toHaveBeenCalledWith({ text: 'private recovery words' });
  expect(JSON.stringify(h.render().root)).not.toContain('private recovery words');
  expect(h.render().prompt.visible).toBe(false);
  jest.advanceTimersByTime(60_000);
  expect(mockRefs[2].current).toBe('');
  expect(h.output.clear).toHaveBeenCalled();
  expect(h.clipboard.clear).toHaveBeenCalled();
  h.cleanup?.();
});
it('keeps failed verification in the prompt and requires fresh input on retry', async () => {
  jest.mocked(revealRecoveryMaterial).mockRejectedValueOnce(new Error('bad passphrase'));
  const h = setup();
  await h.open().onConfirm();
  const { prompt } = h.render();
  expect(prompt.visible).toBe(true);
  expect(prompt.error).toBe('recovery.error');
  expect(prompt.hasValue).toBe(false);
  expect(h.output.setNativeProps).not.toHaveBeenCalled();
  h.input.consume.mockReturnValueOnce(undefined);
  await prompt.onConfirm();
  expect(revealRecoveryMaterial).toHaveBeenCalledTimes(1);
  h.cleanup?.();
});
it('clears the entered password and shows an error when the signer cannot be reread', async () => {
  const h = setup();
  const prompt = h.open();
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
  const first = h.open();
  const pending = first.onConfirm();
  first.onCancel();
  expect(jest.mocked(revealRecoveryMaterial).mock.calls[0][1].signal.aborted).toBe(true);
  expect(h.render().prompt).toMatchObject({ visible: false, busy: false });

  expect(h.open().visible).toBe(true);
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
  const pending = h.open().onConfirm();
  if (reason === 'unmount') h.cleanup?.();
  else change('inactive');
  expect(jest.mocked(revealRecoveryMaterial).mock.calls[0][1].signal.aborted).toBe(true);
  finish({ kind: 'secret', secret: 'private-secret' });
  await pending;
  expect(h.output.setNativeProps).not.toHaveBeenCalled();
  expect(mockRefs[2].current).toBe('');
});
it('clears plaintext and clipboard immediately on inactive/background', async () => {
  let change: (next: AppStateStatus) => void = () => undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    change = listener;
    return { remove: jest.fn() };
  });
  jest.mocked(revealRecoveryMaterial).mockResolvedValue({ kind: 'secret', secret: 'private-secret' });
  const h = setup();
  await h.open().onConfirm();
  change('inactive');
  expect(mockRefs[2].current).toBe('');
  expect(h.output.clear).toHaveBeenCalled();
  expect(h.clipboard.clear).toHaveBeenCalled();
  h.cleanup?.();
});
