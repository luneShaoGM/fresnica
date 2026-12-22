import React, { useState } from 'react';
import { AppState } from 'react-native';

import { InMemoryAccountSignerRepository } from '../../../platform/persistence/memory/InMemoryAccountSignerRepository';
import type { AccountRecord } from '../../../capabilities/account/types';
import type { SignerRecord } from '../../../capabilities/signer/types';
import type { OnboardingProvisioningDependencies } from '../../onboarding/runOnboardingProvisioning';
import { AddAccountScreen } from '../AddAccountScreen';
import { LocalQrScanSheet } from '../../contacts/LocalQrScanSheet';
import { Button, Card } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { SelectField } from '@ui/components/SelectField';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import type { SensitiveTextInputHandle, SensitiveTextInputProps } from '../../onboarding/SensitiveTextInput';
import { appStatePort, nodes, sensitiveField, SensitiveFlowHarness, SYNTHETIC_STELLAR_SECRET } from '../../onboarding/__tests__/sensitiveFlowHarness';

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useState: jest.fn(),
    useRef: jest.fn((initial: unknown) => ({ current: initial })),
    useCallback: jest.fn((callback: unknown) => callback),
    useEffect: jest.fn(),
    useMemo: (factory: () => unknown) => factory(),
    useLayoutEffect: jest.fn(),
    useImperativeHandle: jest.fn(),
  };
});
jest.mock('@react-navigation/native', () => ({ useIsFocused: jest.fn(() => true), useFocusEffect: jest.fn() }));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

jest.mock('../../../locale', () => ({
  useLocalization: () => ({
    t: (key: string, params?: { count?: number }) =>
      ({
        'common.back': 'Back',
        'accounts.add.title': 'Add account',
        'accounts.add.create.title': 'Create new wallet',
        'accounts.add.create.subtitle': 'Generate a new recovery phrase.',
        'accounts.add.importMnemonic.title': 'Import recovery phrase',
        'accounts.add.importMnemonic.subtitle': 'Protect an existing mnemonic.',
        'accounts.add.importMnemonic.intro': 'Import recovery material.',
        'accounts.add.importMnemonic.action': 'Import account',
        'accounts.add.importSecret.title': 'Import Stellar secret',
        'accounts.add.importSecret.subtitle': 'Protect an existing secret.',
        'accounts.add.importSecret.intro': 'Import a Stellar secret.',
        'accounts.add.importSecret.action': 'Import account',
        'accounts.add.deriveHd.title': 'Derive from recovery phrase',
        'accounts.add.deriveHd.subtitle': 'Create another SEP-5 account.',
        'accounts.add.deriveHd.unavailableSubtitle': 'Requires an eligible recovery source.',
        'accounts.add.deriveHd.intro': 'Choose a source and index.',
        'accounts.add.deriveHd.source': 'Recovery source',
        'accounts.add.deriveHd.index': 'Account index',
        'accounts.add.deriveHd.path': 'Derivation path',
        'accounts.add.deriveHd.invalidPath': 'Enter a valid index.',
        'accounts.add.deriveHd.action': 'Derive account',
        'accounts.add.import.secret': 'Stellar secret',
        'accounts.add.import.secretPlaceholder': 'S...',
        'accounts.add.import.mnemonic': 'Recovery phrase',
        'accounts.add.import.mnemonicPlaceholder': 'Enter words in order',
        'accounts.add.import.mnemonicPassphrase': 'Mnemonic passphrase (optional)',
        'accounts.add.import.mnemonicPassphrasePlaceholder': 'Leave blank if none',
        'accounts.add.import.mnemonicIndex': 'Derivation index',
        'accounts.add.import.mnemonicLanguage': 'Mnemonic language (optional)',
        'accounts.add.import.mnemonicLanguagePlaceholder': 'For example: english',
        'accounts.add.watchOnly.title': 'Watch-only account',
        'accounts.add.watchOnly.subtitle': 'Track an address only.',
        'accounts.add.label': 'Account label',
        'accounts.add.labelPlaceholder': 'Additional account',
        'accounts.add.currentPassphrase': 'Current App Passphrase',
        'accounts.add.currentPassphrasePlaceholder': 'Enter current App Passphrase',
        'accounts.add.newPassphrase': 'New App Passphrase',
        'accounts.add.newPassphrasePlaceholder': 'At least 15 characters',
        'accounts.add.confirmPassphrase': 'Confirm App Passphrase',
        'accounts.add.confirmPassphrasePlaceholder': 'Enter it again',
        'accounts.add.passphraseMinimum': `At least ${params?.count ?? 15} characters`,
        'accounts.add.create.existingPassphraseIntro': 'Verify current passphrase.',
        'accounts.add.create.newPassphraseIntro': 'Set the first passphrase.',
        'accounts.add.create.next': 'Continue',
        'accounts.add.passphraseTitle': 'Verify wallet passphrase',
      })[key] ?? key,
  }),
}));

const mockedUseState = useState as unknown as jest.Mock;
const now = new Date('2026-09-16T00:00:00.000Z');

function dependencies(repository = new InMemoryAccountSignerRepository()): OnboardingProvisioningDependencies {
  return {
    repository,
    sdk: {} as never,
    createId: () => 'unused',
    now: () => now,
    networkId: 'stellar-testnet',
  };
}

function protectedSigner(): SignerRecord {
  return {
    id: 'signer-a',
    publicKey: 'GSIGNER',
    kind: 'protected-software',
    envelopeJson: '{envelope}',
    recoveryKind: 'mnemonic',
    backupState: 'confirmed',
    createdAt: now,
    updatedAt: now,
  };
}

type TestProps = Readonly<{
  children?: React.ReactNode;
  label?: string;
  title?: string;
  disabled?: boolean;
}>;

function visit(node: React.ReactNode, callback: (element: React.ReactElement<TestProps>) => void): void {
  if (!React.isValidElement<TestProps>(node)) return;
  callback(node);
  React.Children.forEach(node.props.children, child => visit(child, callback));
}

function renderWithMode(
  mode?: 'create' | 'derive-hd' | 'import-mnemonic' | 'import-secret' | 'watch-only',
  repository?: InMemoryAccountSignerRepository,
) {
  let call = 0;
  mockedUseState.mockImplementation((initial: unknown) => {
    const value = call === 0 && mode !== undefined ? mode : typeof initial === 'function' ? initial() : initial;
    call += 1;
    return [value, jest.fn()];
  });
  return AddAccountScreen({
    dependencies: dependencies(repository),
    onCreatedAccountReady: jest.fn(),
    onAccountPersisted: jest.fn(),
    onWatchOnlyComplete: jest.fn(),
    onCancel: jest.fn(),
  });
}

function sourceAccount(): AccountRecord {
  return {
    id: 'source-account',
    address: 'GSIGNER',
    identityKind: 'classic',
    networkId: 'stellar-testnet',
    label: 'Primary recovery',
    sortOrder: 0,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  };
}

function collectText(node: React.ReactNode, output: string[]): void {
  if (typeof node === 'string' || typeof node === 'number') {
    output.push(String(node));
    return;
  }
  if (!React.isValidElement<TestProps>(node)) return;
  React.Children.forEach(node.props.children, child => collectText(child, output));
}

describe('AddAccountScreen Existing-wallet account choices', () => {
  beforeEach(() => mockedUseState.mockReset());

  it('exposes Create, both Import paths, HD derivation and watch-only', () => {
    const root = renderWithMode();
    const titles: string[] = [];
    visit(root, element => {
      if (element.props.title) titles.push(element.props.title);
    });

    expect(titles).toContain('Create new wallet');
    expect(titles).toContain('Watch-only account');
    expect(titles).toContain('Import recovery phrase');
    expect(titles).toContain('Import Stellar secret');
    expect(titles).toContain('Derive from recovery phrase');
  });

  it('uses the shared verification prompt over the label step when creating an account', () => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createAccountWithSigner({
      account: sourceAccount(),
      signer: protectedSigner(),
      attachedAt: now,
    });
    const harness = new SensitiveFlowHarness();
    const deps = dependencies(repository);
    const render = () => harness.render(() => AddAccountScreen({
      dependencies: deps,
      onCreatedAccountReady: jest.fn(),
      onAccountPersisted: jest.fn(),
      onWatchOnlyComplete: jest.fn(),
      onCancel: jest.fn(),
    }));
    (nodes(render()).find(node => node.props.title === 'Create new wallet')!.props.onPress as () => void)();
    (nodes(render()).find(node => node.props.label === 'Continue')!.props.onPress as () => void)();
    const prompt = nodes(render()).find(node => node.type === PassphrasePrompt)!;
    expect(prompt.props).toMatchObject({
      visible: true,
    });
    expect(prompt.props.description).toBe('Verify current passphrase.');
    expect(prompt.props.verification).toBe(true);
    (prompt.props.onCancel as () => void)();
    expect(nodes(render()).some(node => node.props.label === 'Continue')).toBe(true);
    expect(nodes(render()).some(node => node.props.label === 'Verify wallet passphrase')).toBe(false);
    harness.unmount();
  });

  it.each([
    ['Import recovery phrase', 'Recovery phrase'],
    ['Import Stellar secret', 'Stellar secret'],
  ])('uses the same wallet prompt without duplicate copy for %s', (choice, materialLabel) => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createAccountWithSigner({ account: sourceAccount(), signer: protectedSigner(), attachedAt: now });
    const h = new SensitiveFlowHarness();
    const deps = dependencies(repository);
    const render = () => h.render(() => AddAccountScreen({
      dependencies: deps,
      onCreatedAccountReady: jest.fn(),
      onAccountPersisted: jest.fn(),
      onWatchOnlyComplete: jest.fn(),
      onCancel: jest.fn(),
    }));
    (nodes(render()).find(node => node.props.title === choice)!.props.onPress as () => void)();
    const material = nodes(render()).find(node => node.props.label === materialLabel)!;
    const field = sensitiveField(material.props as SensitiveTextInputProps,
      material.props.inputRef as React.Ref<SensitiveTextInputHandle>);
    field.type(materialLabel === 'Stellar secret'
      ? SYNTHETIC_STELLAR_SECRET
      : 'one two three four five six seven eight nine ten eleven twelve');
    (nodes(render()).find(node => node.props.label === 'Import account')!.props.onPress as () => void)();
    const prompt = nodes(render()).find(node => node.type === PassphrasePrompt)!;
    expect(prompt.props).toMatchObject({
      visible: true,
    });
    expect(prompt.props.description).toBeUndefined();
    (prompt.props.onCancel as () => void)();
    expect(nodes(render()).find(node => node.type === PassphrasePrompt)?.props.visible).toBe(false);
    h.unmount();
    field.close();
  });

  it.each([
    ['Import recovery phrase', 'Recovery phrase', 'only two', 'accounts.add.import.invalidMnemonicFormat'],
    ['Import Stellar secret', 'Stellar secret', SYNTHETIC_STELLAR_SECRET.replace(/.$/u, 'A'), 'accounts.add.import.invalidSecretFormat'],
  ])('blocks wrong %s material before the existing-wallet prompt opens', (choice, materialLabel, input, issue) => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createAccountWithSigner({ account: sourceAccount(), signer: protectedSigner(), attachedAt: now });
    const h = new SensitiveFlowHarness();
    const deps = { ...dependencies(repository), validateStellarSecretChecksum: (secret: string) => secret === SYNTHETIC_STELLAR_SECRET };
    const render = () => h.render(() => AddAccountScreen({
      dependencies: deps,
      onCreatedAccountReady: jest.fn(),
      onAccountPersisted: jest.fn(),
      onWatchOnlyComplete: jest.fn(),
      onCancel: jest.fn(),
    }));
    (nodes(render()).find(node => node.props.title === choice)!.props.onPress as () => void)();
    const control = nodes(render()).find(node => node.props.label === materialLabel)!;
    const material = sensitiveField(control.props as SensitiveTextInputProps,
      control.props.inputRef as React.Ref<SensitiveTextInputHandle>);
    material.type(input);
    const tree = nodes(render());
    expect(tree.find(node => node.props.label === materialLabel)?.props.fieldError).toBe(issue);
    const submit = tree.find(node => node.props.label === 'Import account')!;
    expect(submit.props.disabled).toBe(true);
    (submit.props.onPress as () => void)();
    expect(nodes(render()).find(node => node.type === PassphrasePrompt)?.props.visible).toBe(false);
    expect(JSON.stringify(h.states)).not.toContain(input);
    h.unmount();
    material.close();
  });

  it.each([
    ['import-secret', 'Stellar secret', 'accounts.add.import.scanSecret'],
    ['import-mnemonic', 'Recovery phrase', 'accounts.add.import.scanMnemonic'],
  ] as const)('reopens only an empty %s form after permission; scanning requires a new tap', (mode, fieldLabel, scanLabel) => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createAccountWithSigner({ account: sourceAccount(), signer: protectedSigner(), attachedAt: now });
    const scanner = {
      ScannerView: () => null,
      ingress: { checkCameraPermission: jest.fn(), requestCameraPermission: jest.fn(), openCameraSettings: jest.fn() },
      isClassicAccountAddress: () => false,
    };
    const scoped = { ...scanner.ingress, requestCameraPermission: jest.fn() };
    const onAccountPersisted = jest.fn();
    const h = new SensitiveFlowHarness();
    const deps = dependencies(repository);
    const render = () => nodes(h.render(() => AddAccountScreen({
      dependencies: deps, scanner, initialImportMode: mode, importCameraIngress: { [mode]: scoped },
      onAccountPersisted, onCreatedAccountReady: jest.fn(), onWatchOnlyComplete: jest.fn(), onCancel: jest.fn(),
    })));
    const tree = render();
    const control = tree.find(node => node.props.label === fieldLabel)!;
    const field = sensitiveField(control.props as SensitiveTextInputProps,
      control.props.inputRef as React.Ref<SensitiveTextInputHandle>);
    expect(field.native.read()).toBe('');
    expect(tree.find(node => node.type === LocalQrScanSheet)).toBeUndefined();
    expect(tree.find(node => node.type === PassphrasePrompt)?.props.visible).toBe(false);
    expect(tree.find(node => node.props.label === 'Import account')?.props.disabled).toBe(true);
    expect(scoped.requestCameraPermission).not.toHaveBeenCalled();
    const scanControl = control.props.scanAction as React.ReactElement<React.ComponentProps<typeof NativeIconButton>>;
    expect(scanControl.type).toBe(NativeIconButton);
    expect(scanControl.props.label).toBe(scanLabel);
    scanControl.props.onPress?.();
    expect(render().find(node => node.type === LocalQrScanSheet)?.props.scanner).toMatchObject({ ingress: scoped });
    expect(field.native.read()).toBe('');
    expect(onAccountPersisted).not.toHaveBeenCalled();
    h.unmount();
    field.close();
  });

  it.each([
    ['Import recovery phrase', 'Recovery phrase', 'accounts.add.import.scanMnemonic',
      '  one   two three four five six seven eight nine ten eleven twelve\n',
      'one two three four five six seven eight nine ten eleven twelve'],
    ['Import Stellar secret', 'Stellar secret', 'accounts.add.import.scanSecret',
      `  ${SYNTHETIC_STELLAR_SECRET}\n`, SYNTHETIC_STELLAR_SECRET],
  ] as const)('fills only the active %s field and still requires explicit import', (choice, fieldLabel, scanLabel, qr, expected) => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createAccountWithSigner({ account: sourceAccount(), signer: protectedSigner(), attachedAt: now });
    const protectSecret = jest.fn();
    const protectMnemonic = jest.fn();
    const deps: OnboardingProvisioningDependencies = {
      ...dependencies(repository),
      sdk: { protectSecret, protectMnemonic } as never,
      validateStellarSecretChecksum: value => value === SYNTHETIC_STELLAR_SECRET,
    };
    const onAccountPersisted = jest.fn();
    const scanner = {
      ScannerView: () => null,
      ingress: {
        checkCameraPermission: jest.fn().mockResolvedValue('granted'),
        requestCameraPermission: jest.fn(),
        openCameraSettings: jest.fn(),
      },
      isClassicAccountAddress: () => false,
    };
    const h = new SensitiveFlowHarness();
    const addEventListener = jest.mocked(AppState.addEventListener);
    const originalAddImplementation = addEventListener.getMockImplementation();
    const os = appStatePort();
    const render = () => nodes(h.render(() => AddAccountScreen({
      dependencies: deps, scanner, onAccountPersisted, onCreatedAccountReady: jest.fn(),
      onWatchOnlyComplete: jest.fn(), onCancel: jest.fn(),
    })));
    const button = (label: string) => render().find(node => node.props.label === label)!;
    const scanControl = () => button(fieldLabel).props.scanAction as
      React.ReactElement<React.ComponentProps<typeof NativeIconButton>>;
    const scan = () => {
      scanControl().props.onPress?.();
      return render().find(node => node.type === LocalQrScanSheet)!.props as
        React.ComponentProps<typeof LocalQrScanSheet>;
    };

    (render().find(node => node.props.title === choice)!.props.onPress as () => void)();
    const control = button(fieldLabel);
    expect(scanControl().type).toBe(NativeIconButton);
    expect(scanControl().props).toMatchObject({ label: scanLabel, icon: { type: AppIcon, props: { name: 'scan' } } });
    const field = sensitiveField(control.props as SensitiveTextInputProps,
      control.props.inputRef as React.Ref<SensitiveTextInputHandle>);
    const cancelled = scan();
    cancelled.onClose();
    expect(cancelled.onAccept(qr)).toBe(false);
    expect(field.native.read()).toBe('');

    const blurred = scan();
    h.blur();
    h.focus();
    expect(blurred.onAccept(qr)).toBe(false);
    expect(field.native.read()).toBe('');

    const background = scan();
    os.change('background');
    os.change('active');
    expect(background.onAccept(qr)).toBe(false);

    const current = scan();
    expect(scanControl().props.disabled).toBe(true);
    for (const invalid of ['https://example.invalid/', 'web+stellar:pay?amount=1', 'x'.repeat(1025),
      fieldLabel === 'Stellar secret' ? SYNTHETIC_STELLAR_SECRET.replace(/.$/u, 'A') : 'only two']) {
      expect(current.onAccept(invalid)).toBe(false);
      expect(field.native.read()).toBe('');
    }
    expect(button('Import account').props.disabled).toBe(true);
    expect(current.onAccept(qr)).toBe(true);
    expect(field.native.read()).toBe(expected);
    expect(field.handle.current?.read()).toBe(expected);
    expect(field.inputProps().secureTextEntry === true).toBe(fieldLabel === 'Stellar secret');
    expect(current.onAccept(qr)).toBe(false);
    expect(JSON.stringify(h.states)).not.toContain(expected);
    expect(render().find(node => node.type === LocalQrScanSheet)).toBeUndefined();
    expect(render().find(node => node.type === PassphrasePrompt)?.props.visible).toBe(false);
    expect(onAccountPersisted).not.toHaveBeenCalled();
    expect(protectMnemonic).not.toHaveBeenCalled();
    expect(protectSecret).not.toHaveBeenCalled();

    (button('Import account').props.onPress as () => void)();
    expect(render().find(node => node.type === PassphrasePrompt)?.props.visible).toBe(true);
    os.change('inactive');
    expect(field.native.read()).toBe('');
    h.unmount();
    os.close();
    if (originalAddImplementation) addEventListener.mockImplementation(originalAddImplementation);
    field.close();
  });

  it.each([
    ['create', 'Continue', ['Account label']],
    ['import-mnemonic', 'Import account', ['Account label', 'Recovery phrase', 'Derivation index']],
    ['import-secret', 'Import account', ['Account label', 'Stellar secret']],
    ['derive-hd', 'Derive account', ['Account label', 'Recovery source', 'Account index']],
    ['watch-only', 'accounts.add.watchOnly.action', ['Account label', 'accounts.add.watchOnly.address']],
  ] as const)('gives %s one bordered field group and keeps the submit action outside it', (mode, action, labels) => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createAccountWithSigner({ account: sourceAccount(), signer: protectedSigner(), attachedAt: now });
    const tree = nodes(renderWithMode(mode, repository));
    const card = tree.find(node => node.type === Card)!;
    expect(card).toBeDefined();
    const form = nodes(card);
    expect(form.map(node => node.props.label)).toEqual(expect.arrayContaining([...labels]));
    expect(form.some(node => node.type === Button)).toBe(false);
    expect(tree.find(node => node.type === Button && node.props.label === action)).toBeDefined();
    expect(form.some(node => node.props.label === 'Current App Passphrase')).toBe(false);
  });

  it('keeps HD derivation unavailable until an eligible mnemonic source exists', () => {
    const root = renderWithMode();
    let disabled: boolean | undefined;
    visit(root, element => {
      if (element.props.title === 'Derive from recovery phrase') disabled = element.props.disabled;
    });
    expect(disabled).toBe(true);
  });

  it('shows explicit source, index, SEP-5 path and current passphrase for HD derivation', () => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createAccountWithSigner({
      account: sourceAccount(),
      signer: protectedSigner(),
      attachedAt: now,
    });
    const harness = new SensitiveFlowHarness();
    const deps = dependencies(repository);
    const render = () => harness.render(() => AddAccountScreen({
      dependencies: deps,
      onCreatedAccountReady: jest.fn(),
      onAccountPersisted: jest.fn(),
      onWatchOnlyComplete: jest.fn(),
      onCancel: jest.fn(),
    }));
    const choices = nodes(render());
    (choices.find(node => node.props.title === 'Derive from recovery phrase')!.props.onPress as () => void)();
    const source = nodes(render()).find(node => node.type === SelectField)!;
    expect(source.props.value).toBe('');
    expect(source.props.options).toEqual([{
      value: 'signer-a',
      label: 'Primary recovery',
      description: 'GSIGNER',
      accessibilityLabel: 'Primary recovery: GSIGNER',
    }]);
    (source.props.onValueChange as (value: string) => void)('signer-a');
    const root = render();
    const hidden = nodes(root).find(node => node.type === PassphrasePrompt)!;
    expect(hidden.props.visible).toBe(false);
    (nodes(root).find(node => node.props.label === 'Derive account')!.props.onPress as () => void)();
    const shown = nodes(render()).find(node => node.type === PassphrasePrompt)!;
    expect(shown.props).toMatchObject({
      visible: true,
    });
    expect(shown.props.description).toBeUndefined();
    (shown.props.onCancel as () => void)();
    expect(nodes(render()).find(node => node.type === PassphrasePrompt)!.props.visible).toBe(false);
    const labels: string[] = [];
    const textContent: string[] = [];
    visit(root, element => {
      if (element.type !== PassphrasePrompt && element.props.label) labels.push(element.props.label);
    });
    collectText(root, textContent);

    expect(labels).toContain('Account label');
    expect(labels).toContain('Account index');
    expect(labels).not.toContain('Current App Passphrase');
    expect(labels).not.toContain('Recovery phrase');
    const selectedSource = nodes(root).find(node => node.type === SelectField)!;
    expect(selectedSource.props.value).toBe('signer-a');
    expect((selectedSource.props.options as readonly { value: string; description?: string }[])
      .find(option => option.value === selectedSource.props.value)?.description).toBe('GSIGNER');
    expect(textContent).toContain("m/44'/148'/1'");
    harness.unmount();
  });

  it('retires the authorization when the exact HD source protection changes', () => {
    const repository = new InMemoryAccountSignerRepository();
    const signer = protectedSigner();
    repository.createAccountWithSigner({ account: sourceAccount(), signer, attachedAt: now });
    const harness = new SensitiveFlowHarness();
    const deps = dependencies(repository);
    const derive = jest.fn();
    deps.sdk.deriveMnemonicSigner = derive;
    const render = () => harness.render(() => AddAccountScreen({
      dependencies: deps,
      onCreatedAccountReady: jest.fn(),
      onAccountPersisted: jest.fn(),
      onWatchOnlyComplete: jest.fn(),
      onCancel: jest.fn(),
    }));
    (nodes(render()).find(n => n.props.title === 'Derive from recovery phrase')!.props.onPress as () => void)();
    (nodes(render()).find(n => n.type === SelectField)!.props.onValueChange as (v: string) => void)(signer.id);
    (nodes(render()).find(n => n.props.label === 'Derive account')!.props.onPress as () => void)();
    const prompt = nodes(render()).find(n => n.type === PassphrasePrompt)!.props as React.ComponentProps<typeof PassphrasePrompt>;
    expect(prompt.visible).toBe(true);
    const consume = jest.fn(() => 'fixture-current-password');
    prompt.inputRef.current = { clear: jest.fn(), consume };
    repository.replaceProtection([signer], [{ id: signer.id, protectedSigner: {
      signerPublicKey: signer.publicKey, envelopeJson: '{different-envelope}',
    } }], now);
    prompt.onConfirm();
    expect(nodes(render()).find(n => n.type === PassphrasePrompt)!.props.visible).toBe(false);
    expect(consume).not.toHaveBeenCalled();
    expect(derive).not.toHaveBeenCalled();
    harness.unmount();
  });

  it('does not lay out a current App Passphrase field when a protected signer already exists', () => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createSigner(protectedSigner());
    const root = renderWithMode('create', repository);
    const labels: string[] = [];
    visit(root, element => {
      if (element.type !== PassphrasePrompt && element.props.label) labels.push(element.props.label);
    });

    expect(labels).not.toContain('Current App Passphrase');
    expect(labels).not.toContain('New App Passphrase');
    expect(labels).not.toContain('Confirm App Passphrase');
  });

  it('asks for a new confirmed App Passphrase on the Generate step when no protected signer exists', () => {
    const h = new SensitiveFlowHarness();
    const deps = dependencies();
    const render = () => h.render(() => AddAccountScreen({
      dependencies: deps,
      onCreatedAccountReady: jest.fn(),
      onAccountPersisted: jest.fn(),
      onWatchOnlyComplete: jest.fn(),
      onCancel: jest.fn(),
    }));
    (nodes(render()).find(node => node.props.title === 'Create new wallet')!.props.onPress as () => void)();
    const labelStep = nodes(render());
    expect(labelStep.some(node => node.props.label === 'New App Passphrase')).toBe(false);
    (labelStep.find(node => node.props.label === 'Continue')!.props.onPress as () => void)();
    const labels = nodes(render()).filter(node => node.type !== PassphrasePrompt).map(node => node.props.label);
    expect(labels).toContain('New App Passphrase');
    expect(labels).toContain('Confirm App Passphrase');
    expect(labels).not.toContain('Current App Passphrase');
    h.unmount();
  });

  it('shows mnemonic recovery metadata fields without placing them in navigation state', () => {
    const root = renderWithMode('import-mnemonic');
    const labels: string[] = [];
    visit(root, element => {
      if (element.type !== PassphrasePrompt && element.props.label) labels.push(element.props.label);
    });

    expect(labels).toContain('Recovery phrase');
    expect(labels).toContain('Mnemonic passphrase (optional)');
    expect(labels).toContain('Derivation index');
    expect(labels).toContain('Mnemonic language (optional)');
    expect(labels).toContain('New App Passphrase');
    expect(labels).toContain('Confirm App Passphrase');
  });

  it('shows the Stellar secret without an inline wallet passphrase when signers exist', () => {
    const repository = new InMemoryAccountSignerRepository();
    repository.createSigner(protectedSigner());
    const root = renderWithMode('import-secret', repository);
    const labels: string[] = [];
    visit(root, element => {
      if (element.type !== PassphrasePrompt && element.props.label) labels.push(element.props.label);
    });

    expect(labels).toContain('Stellar secret');
    expect(labels).not.toContain('Current App Passphrase');
    expect(labels).not.toContain('Confirm App Passphrase');
  });
});

it('requires short-password consent, resets it on edit, and prevents weak-password override', () => {
  const h = new SensitiveFlowHarness();
  const fields = new Map<string, ReturnType<typeof sensitiveField>>();
  const deps = dependencies();
  const render = () => h.render(() => AddAccountScreen({
    dependencies: deps,
    onCreatedAccountReady: jest.fn(),
    onAccountPersisted: jest.fn(),
    onWatchOnlyComplete: jest.fn(),
    onCancel: jest.fn(),
  }));
  const choices = nodes(render());
  (choices.find(node => node.props.title === 'Create new wallet')!.props.onPress as () => void)();
  (nodes(render()).find(node => node.props.label === 'Continue')!.props.onPress as () => void)();
  const draw = () => {
    const rendered = nodes(render());
    for (const node of rendered.filter(value => value.type !== PassphrasePrompt && value.props.inputRef)) {
      const label = String(node.props.label);
      const field = fields.get(label) ?? sensitiveField(node.props as SensitiveTextInputProps,
        node.props.inputRef as React.Ref<SensitiveTextInputHandle>);
      field.render(node.props as SensitiveTextInputProps);
      fields.set(label, field);
    }
    return {
      edit: (label: string, value: string) => fields.get(label)!.type(value),
      consent: rendered.find(n => typeof n.props.onAccept === 'function')!.props,
      create: rendered.find(n => n.props.label === 'Continue')!.props,
    };
  };
  draw().edit('New App Passphrase', 'river sky');
  draw().edit('Confirm App Passphrase', 'river sky');
  expect(draw().create.disabled).toBe(true);
  (draw().consent.onAccept as (v: boolean) => void)(true);
  expect(draw().create.disabled).toBe(false);
  draw().edit('New App Passphrase', 'river moon');
  draw().edit('Confirm App Passphrase', 'river moon');
  expect(draw().consent.accepted).toBe(false);
  expect(draw().create.disabled).toBe(true);
  draw().edit('New App Passphrase', '111111111111111');
  draw().edit('Confirm App Passphrase', '111111111111111');
  (draw().consent.onAccept as (v: boolean) => void)(true);
  expect(draw().create.disabled).toBe(true);
  expect(JSON.stringify(h.states)).not.toContain('111111111111111');
  h.unmount();
  fields.forEach(field => field.close());
});
