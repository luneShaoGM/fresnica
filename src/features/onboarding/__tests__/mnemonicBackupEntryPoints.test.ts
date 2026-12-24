import { AppIcon } from '@ui/components/AppIcon';
import { BottomSheet } from '@ui/components/BottomSheet/BottomSheet';
import { NativeButton } from '@ui/components/NativeButton';
import { SkeletonBlock } from '@ui/components/SkeletonBlock/SkeletonBlock';
import React from 'react';
import { BackHandler, NativeModules, Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { defaultTheme } from '@ui/theme';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PendingMnemonicDraftExit } from '../PendingMnemonicDraftExit';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { InMemoryAccountSignerRepository } from '../../../platform/persistence/memory/InMemoryAccountSignerRepository';
import type { AccountRecord } from '../../../capabilities/account/types';
import type { SignerRecord } from '../../../capabilities/signer/types';
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import { AddAccountScreen } from '../../accounts/AddAccountScreen';
import { importExistingWalletAccount } from '../../accounts/importExistingWalletAccount';
import { OnboardingScreen } from '../OnboardingScreen';
import { completeMnemonicBackup, resolveOnboardingBootstrap } from '../onboardingBootstrap';
import { MnemonicLanguageField, MnemonicWordCountField } from '../MnemonicWordCountField';
import { DraftMnemonicBackup } from '../DraftMnemonicBackup';
import type { GenerateMnemonicInput } from '../../../capabilities/ports/fresnicaTypes';
import { PendingMnemonicBackupScreen } from '../PendingMnemonicBackupScreen';
import { MnemonicBackupVerification, type MnemonicBackupVerificationHandle } from '../MnemonicBackupVerification';
import { SensitiveTextInput, type SensitiveTextInputHandle, type SensitiveTextInputProps } from '../SensitiveTextInput';
import { runSecretImportOnboarding, type OnboardingProvisioningDependencies } from '../runOnboardingProvisioning';
import { SYNTHETIC_STELLAR_SECRET, appStatePort, nodes, sensitiveField, SensitiveFlowHarness } from './sensitiveFlowHarness';
import { mnemonicBackupHarness } from './mnemonicBackupHarness';

jest.mock('../backupCaptureProtection', () => ({
  useBackupCaptureProtection: () => jest.requireActual('@platform/system/recoveryCaptureProtection').startRecoveryCaptureProtection,
}));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useMemo: (factory: () => unknown) => factory(),
  useState: jest.fn(), useRef: jest.fn(), useEffect: jest.fn(), useLayoutEffect: jest.fn(), useCallback: jest.fn(), useImperativeHandle: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn(), useIsFocused: jest.fn() }));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../locale', () => ({ useLocalization: () => ({
  t: (key: string, params?: { position: number }) => params?.position ? `${key}:${params.position}` : ({
    'accounts.add.create.title': 'Create new wallet',
    'accounts.add.importMnemonic.title': 'Import recovery phrase',
    'accounts.add.importSecret.title': 'Import Stellar secret',
    'accounts.add.watchOnly.title': 'Watch-only account',
    'accounts.add.label': 'Account label',
    'accounts.add.watchOnly.address': 'Stellar address',
    'accounts.add.import.secret': 'Stellar secret',
    'accounts.add.import.mnemonic': 'Recovery phrase',
    'onboarding.appPassphrase': 'App passphrase',
    'accounts.add.confirmPassphrase': 'Confirm app passphrase',
    'onboarding.revealPhrase': 'Reveal recovery phrase',
  } as Record<string, string>)[key] ?? key,
}) }));
jest.mock('../runOnboardingProvisioning', () => ({
  ...jest.requireActual('../runOnboardingProvisioning'),
  runSecretImportOnboarding: jest.fn(),
}));
jest.mock('../../accounts/importExistingWalletAccount', () => ({ importExistingWalletAccount: jest.fn() }));

const mnemonic = 'alpha beta gamma delta epsilon zeta golf hotel india juliet kilo lima';
const simplifiedMnemonic = '甲 乙 丙 丁 戊 己 庚 辛 壬 癸 子 丑';
const traditionalMnemonic = '臺 灣 學 習 廣 開 萬 國 鄉 雲 電 風';
const passphrase = 'amber river below silver clouds';
const now = new Date('2026-11-24T00:00:00Z');
const account: AccountRecord = {
  id: 'account-created', address: 'GCREATED', identityKind: 'classic', networkId: 'stellar-testnet',
  label: 'Created', sortOrder: 0, hidden: false, createdAt: now, updatedAt: now,
};
const signer: SignerRecord = {
  id: 'signer-created', publicKey: 'GCREATED', kind: 'protected-software', envelopeJson: '{opaque-envelope}',
  recoveryKind: 'mnemonic', backupState: 'pending', createdAt: now, updatedAt: now,
};

function fixture() {
  const repository = new InMemoryAccountSignerRepository();
  const reveal = jest.fn().mockResolvedValue({ kind: 'mnemonic', mnemonic, language: 'english', index: 0 });
  const dependencies: OnboardingProvisioningDependencies = {
    repository, sdk: { reveal } as unknown as OnboardingProvisioningDependencies['sdk'],
    createId: () => 'unused', now: () => now, networkId: 'stellar-testnet',
  };
  const persist = () => repository.createAccountWithSigner({ account, signer, attachedAt: now });
  const created = { account: { account, signer }, backup: { mnemonic, language: 'english', index: 0 },
    systemAuthRegistration: 'not-configured' as const };
  return { repository, dependencies, reveal, persist, created };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function realCreateFixture(kind: 'first-run' | 'existing-wallet') {
  const f = fixture();
  function phraseFor(strength: number, ordinal: number, language = 'english') {
    const original = language === 'chinese_simplified' ? simplifiedMnemonic
      : language === 'chinese_traditional' ? traditionalMnemonic : mnemonic;
    const base = ordinal > 6 ? original.split(' ').reverse().join(' ') : original;
    return {
      signer: { signerPublicKey: 'GDRAFT' + ordinal, envelopeJson: '{opaque-' + ordinal + '}' },
      mnemonic: strength === 256 ? base + ' ' + base : base,
      language,
      index: 0,
    };
  }
  const generated = phraseFor(256, 1);
  const generation = deferred<typeof generated>();
  let ordinal = 0;
  const generate = jest.fn((input: GenerateMnemonicInput) => {
    ordinal += 1;
    return ordinal === 1 ? generation.promise : Promise.resolve(phraseFor(input.strength, ordinal, input.language));
  });
  const verify = jest.fn().mockResolvedValue(true);
  f.dependencies.sdk = {
    ...f.dependencies.sdk,
    generateMnemonic: generate,
    verifyProtectedSignerPassphrase: verify,
    parseAccount: async (address: string) => ({ kind: 'classic' as const, address, publicKey: address }),
  };
  let nextId = 0;
  f.dependencies.createId = recordKind => `${recordKind}-${++nextId}`;
  if (kind === 'existing-wallet') f.repository.createAccountWithSigner({
    account: { ...account, id: 'existing-account', address: 'GEXISTING' },
    signer: { ...signer, id: 'existing-signer', publicKey: 'GEXISTING', backupState: 'confirmed' },
    attachedAt: now,
  });
  return { ...f, generated, generation, generate, verify };
}

function realFirstProtectionFixture(kind: 'first-run' | 'existing-wallet') {
  const f = realCreateFixture('first-run');
  if (kind === 'existing-wallet') f.repository.createAccount({
    ...account, id: 'watch-only', address: 'GWATCH',
  });
  const imported: Awaited<ReturnType<FresnicaSdkPort['protectSecret']>> = {
    signerPublicKey: 'GIMPORTED', envelopeJson: '{imported-envelope}',
  };
  const importing = deferred<typeof imported>();
  const protectSecret = jest.fn(() => importing.promise);
  const protectMnemonic = jest.fn(() => importing.promise);
  f.dependencies.sdk = { ...f.dependencies.sdk, protectSecret, protectMnemonic };
  const existing = jest.requireActual<typeof import('../../accounts/importExistingWalletAccount')>(
    '../../accounts/importExistingWalletAccount',
  );
  const onboarding = jest.requireActual<typeof import('../runOnboardingProvisioning')>('../runOnboardingProvisioning');
  jest.mocked(importExistingWalletAccount).mockImplementation(existing.importExistingWalletAccount);
  jest.mocked(runSecretImportOnboarding).mockImplementation(onboarding.runSecretImportOnboarding);
  return { ...f, imported, importing, protectSecret, protectMnemonic };
}

function screenHarness(renderScreen: () => React.ReactElement) {
  const h = new SensitiveFlowHarness();
  const fields = new Map<string, ReturnType<typeof sensitiveField>>();
  let root: React.ReactElement;
  const render = () => {
    root = h.render(renderScreen);
    const current = new Set<string>();
    for (const node of nodes(root)) {
      if (node.type === PassphrasePrompt) continue;
      if (!node.props.inputRef && node.type !== SensitiveTextInput) continue;
      const label = String(node.props.label ?? node.props.accessibilityLabel);
      current.add(label);
      const field = fields.get(label) ?? sensitiveField(node.props as SensitiveTextInputProps,
        (node.props.inputRef ?? node.props.ref) as React.Ref<SensitiveTextInputHandle>);
      field.render(node.props as SensitiveTextInputProps);
      fields.set(label, field);
    }
    for (const [label, field] of fields) if (!current.has(label)) { field.close(); fields.delete(label); }
    return root;
  };
  const callback = (label: string) => {
    const actualLabel = ({ 'accounts.add.create.title': 'Create new wallet', 'accounts.add.importSecret.title': 'Import Stellar secret', 'accounts.add.importMnemonic.title': 'Import recovery phrase' } as Record<string, string>)[label] ?? label;
    const action = nodes(root).find(node => (node.props.label === actualLabel || node.props.title === actualLabel
      || (typeof node.props.onPress === 'function' && nodes(node).some(child => child.props.children === actualLabel)))
      && typeof node.props.onPress === 'function');
    if (!action) throw new Error(`missing-action:${label}`);
    return action.props.onPress as () => void | Promise<void>;
  };
  const press = (label: string) => callback(label)();
  const authorization = () => {
    const prompt = nodes(render()).find(node => node.type === PassphrasePrompt);
    if (!prompt?.props.visible) throw new Error('missing-wallet-passphrase-prompt');
    return prompt.props as React.ComponentProps<typeof PassphrasePrompt>;
  };
  const enterPassphrase = (credential: string) => {
    let value = credential;
    const prompt = authorization();
    prompt.inputRef.current = {
      clear: jest.fn(() => { value = ''; }),
      consume: jest.fn(() => { const result = value; value = ''; return result || undefined; }),
    };
    prompt.onPresenceChange(Boolean(credential));
    return { read: () => value, verify: authorization().onConfirm };
  };
  const authorize = (credential: string) => enterPassphrase(credential).verify();
  render();
  return {
    h, render, press, callback, authorization, authorize, enterPassphrase, root: () => root,
    field: (label: string) => {
      const actualLabel = ({ 'accounts.add.import.secret': 'Stellar secret', 'accounts.add.import.mnemonic': 'Recovery phrase', 'accounts.add.confirmPassphrase': 'Confirm app passphrase', 'accounts.add.label': 'Account label' } as Record<string, string>)[label] ?? label;
      const found = fields.get(actualLabel);
      if (!found) throw new Error(`missing-field:${label}`);
      return found;
    },
    back() { (nodes(root).find(node => typeof node.props.onBack === 'function')!.props.onBack as () => void)(); },
    verifier() {
      const node = nodes(root).find(value => value.type === MnemonicBackupVerification)!;
      expect(node).toBeDefined();
      expect(node.props).not.toHaveProperty('mnemonic');
      const v = mnemonicBackupHarness(node.props.onVerified as () => Promise<void>,
        node.props.ref as React.Ref<MnemonicBackupVerificationHandle>,
        node.props.appearance as React.ComponentProps<typeof MnemonicBackupVerification>['appearance'], {
          beforePhrase: node.props.beforePhrase as React.ReactNode,
          disabled: node.props.disabled as boolean | undefined,
          loadingWordCount: node.props.loadingWordCount as number | undefined,
          onCaptureUnavailable: node.props.onCaptureUnavailable as (() => void) | undefined,
          onVerifyLater: node.props.onVerifyLater as (() => void) | undefined,
          onPhrasePhaseChange: node.props.onPhrasePhaseChange as ((showPhrase: boolean) => void) | undefined,
        });
      v.render();
      return v;
    },
    close() { h.unmount(); fields.forEach(field => field.close()); },
  };
}

async function settle() { for (let i = 0; i < 64; i += 1) await Promise.resolve(); }

let lifecycle: ReturnType<typeof appStatePort>;
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Math, 'random').mockReturnValue(0);
  lifecycle = appStatePort();
});
afterEach(() => { lifecycle.close(); jest.restoreAllMocks(); });

type EntryKind = 'first-run' | 'existing-wallet';
type ProtectedMethod = 'create' | 'secret' | 'mnemonic';

const createContinue = 'accounts.add.create.next';
function openGeneration(h: ReturnType<typeof screenHarness>) {
  h.render();
  h.press('accounts.add.create.next');
  h.render();
}

function mountProtectedEntry(
  kind: EntryKind,
  dependencies: OnboardingProvisioningDependencies,
  complete: () => void,
  refresh = jest.fn(),
) {
  return screenHarness(() => kind === 'first-run'
    ? OnboardingScreen({ dependencies, onComplete: complete })
    : AddAccountScreen({ dependencies, onCreatedAccountReady: complete, onAccountPersisted: refresh,
      onWatchOnlyComplete: jest.fn(), onCancel: jest.fn() }));
}

function startWalletBackedCreate(h: ReturnType<typeof screenHarness>, kind: EntryKind) {
  h.press(kind === 'first-run' ? 'Create new wallet' : 'accounts.add.create.title');
  openGeneration(h);
  if (kind === 'existing-wallet') {
    h.authorize(passphrase);
  } else {
    h.field('App passphrase').type(passphrase);
    h.field('Confirm app passphrase').type(passphrase);
    h.render();
    h.press(createContinue);
  }
}

function mountDraft(h: ReturnType<typeof screenHarness>) {
  const child = () => {
    const element = nodes(h.render()).find(node => node.type === DraftMnemonicBackup);
    if (!element) throw new Error('missing-live-draft');
    return DraftMnemonicBackup(element.props as React.ComponentProps<typeof DraftMnemonicBackup>);
  };
  return screenHarness(child);
}

it('keeps incorrect wallet credentials in the verification flow and generates only after a fresh retry', async () => {
  const f = realCreateFixture('existing-wallet');
  f.verify.mockResolvedValueOnce(false);
  const h = mountProtectedEntry('existing-wallet', f.dependencies, jest.fn());
  h.press('accounts.add.create.title');
  openGeneration(h);
  const first = h.enterPassphrase('wrong');
  await first.verify();
  expect(first.read()).toBe('');
  expect(h.authorization().error).toBe('passphrase.prompt.incorrect');
  expect(f.generate).not.toHaveBeenCalled();
  expect(nodes(h.render()).some(node => node.type === DraftMnemonicBackup)).toBe(false);
  h.authorize(passphrase);
  await settle();
  expect(f.generate).toHaveBeenCalledTimes(1);
  f.generation.resolve(f.generated);
  await settle();
  expect(nodes(h.render()).some(node => node.type === DraftMnemonicBackup)).toBe(true);
  h.close();
});

it.each(['first-run', 'existing-wallet'] as const)('switches language and size in %s and saves only the chosen verified draft', async kind => {
  const f = realCreateFixture(kind);
  const completion = jest.fn();
  const h = mountProtectedEntry(kind, f.dependencies, completion);
  const initialCount = f.repository.listAccounts().length;
  startWalletBackedCreate(h, kind);
  await settle();
  expect(f.generate).toHaveBeenCalledTimes(1);
  expect(f.repository.listAccounts()).toHaveLength(initialCount);
  const loadingDraft = mountDraft(h);
  const placeholder = loadingDraft.verifier();
  const placeholders = nodes(placeholder.root());
  const busyGrid = placeholders.find(node => node.props.accessibilityRole === 'progressbar');
  expect(busyGrid?.props).toMatchObject({ accessibilityLabel: 'common.loading', accessibilityState: { busy: true } });
  const loadingLayout = StyleSheet.flatten(busyGrid?.props.style as StyleProp<ViewStyle>);
  expect(loadingLayout).toEqual({
    marginHorizontal: defaultTheme.spacing.md, padding: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 6,
  });
  expect(placeholders.filter(node => node.type === SkeletonBlock)).toHaveLength(24);
  expect(placeholders.some(node => node.props.children === 'backup.verify.captureWarning')).toBe(true);
  expect(placeholder.outputs()).toHaveLength(0);
  expect(nodes(placeholder.root()).find(node => node.props.label === 'backup.verify.start')?.props.disabled).toBe(true);
  placeholder.close(); loadingDraft.close();
  f.generation.resolve(f.generated); await settle();
  expect(f.generate.mock.calls.map(([data]) => data.strength)).toEqual([256, 128, 256, 128, 256, 128]);
  expect(f.repository.listAccounts()).toHaveLength(initialCount);
  expect(JSON.stringify(h.h.states)).not.toContain(mnemonic);
  expect(JSON.stringify(h.render())).not.toContain(mnemonic);
  const d = mountDraft(h);
  const backup = d.verifier();
  const readyGrid = nodes(backup.root()).find(node =>
    StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>)?.flexWrap === 'wrap'
      && nodes(node).some(child => child.props.accessibilityLabel === 'backup.verify.wordAccessibilityLabel:1'));
  expect(readyGrid).toBeDefined();
  expect(StyleSheet.flatten(readyGrid?.props.style as StyleProp<ViewStyle>)).toMatchObject({
    ...loadingLayout, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, backgroundColor: defaultTheme.colors.surface,
  });
  const selector = () => {
    const verifier = nodes(d.render()).find(node => node.type === MnemonicBackupVerification);
    const fields = nodes(verifier?.props.beforePhrase as React.ReactNode);
    return fields.find(node => node.type === MnemonicWordCountField)!.props as React.ComponentProps<typeof MnemonicWordCountField>;
  };
  const language = () => {
    const verifier = nodes(d.render()).find(node => node.type === MnemonicBackupVerification);
    return nodes(verifier?.props.beforePhrase as React.ReactNode)
      .find(node => node.type === MnemonicLanguageField)!.props as React.ComponentProps<typeof MnemonicLanguageField>;
  };
  const pickLanguage = (value: 'english' | 'chinese_simplified' | 'chinese_traditional') => {
    language().onValueChange(value); d.render(); backup.render();
  };
  expect(language().value).toBe('english');
  expect(selector().value).toBe('24');
  expect(backup.outputs().map(output => output.read())).toEqual((mnemonic + ' ' + mnemonic).split(' '));
  selector().onValueChange('12'); d.render(); backup.render();
  expect(backup.outputs().map(output => output.read())).toEqual(mnemonic.split(' '));
  selector().onValueChange('24'); d.render(); backup.render();
  expect(backup.outputs().map(output => output.read())).toEqual((mnemonic + ' ' + mnemonic).split(' '));
  pickLanguage('chinese_traditional');
  expect(backup.outputs().map(output => output.read())).toEqual((traditionalMnemonic + ' ' + traditionalMnemonic).split(' '));
  selector().onValueChange('12'); d.render(); backup.render();
  expect(backup.outputs().map(output => output.read())).toEqual(traditionalMnemonic.split(' '));
  pickLanguage('chinese_simplified');
  expect(backup.outputs().map(output => output.read())).toEqual(simplifiedMnemonic.split(' '));
  pickLanguage('english');
  expect(backup.outputs().map(output => output.read())).toEqual(mnemonic.split(' '));
  pickLanguage('chinese_simplified');
  expect(JSON.stringify(d.h.states)).not.toContain(simplifiedMnemonic);
  expect(JSON.stringify(d.render())).not.toContain(simplifiedMnemonic);
  backup.close();
  const selected = d.verifier();
  expect(selected.outputs().map(output => output.read())).toEqual(simplifiedMnemonic.split(' '));
  await selected.verify(simplifiedMnemonic.split(' ').slice(0, 3)); await settle();
  expect(f.generate).toHaveBeenCalledTimes(6);
  expect(f.repository.listAccounts()).toHaveLength(initialCount + 1);
  expect(f.repository.listSigners().find(value => value.publicKey === 'GDRAFT4')?.backupState).toBe('confirmed');
  expect(f.repository.listSigners().some(value => value.publicKey === 'GDRAFT1')).toBe(false);
  expect(completion).toHaveBeenCalledTimes(1);
  selected.close(); d.close(); h.close();
});

it('regenerates only the displayed language and length with a fresh wallet password', async () => {
  const f = realCreateFixture('existing-wallet');
  const h = mountProtectedEntry('existing-wallet', f.dependencies, jest.fn());
  startWalletBackedCreate(h, 'existing-wallet');
  await settle(); f.generation.resolve(f.generated); await settle();
  const d = mountDraft(h);
  const v = d.verifier();
  const controls = () => {
    const verifier = nodes(d.render()).find(node => node.type === MnemonicBackupVerification);
    return nodes(verifier?.props.beforePhrase as React.ReactNode);
  };
  const pick = (value: '24' | '12') => {
    const row = controls().find(node => node.type === MnemonicWordCountField)!;
    (row.props.onValueChange as (count: '24' | '12') => void)(value);
    d.render(); v.render();
  };
  pick('12');
  const language = controls().find(node => node.type === MnemonicLanguageField)!;
  (language.props.onValueChange as (value: 'chinese_traditional') => void)('chinese_traditional');
  d.render(); v.render();
  const header = () => {
    const node = nodes(d.render()).find(candidate => candidate.type === CenteredPageHeader);
    return node?.props as React.ComponentProps<typeof CenteredPageHeader> | undefined;
  };
  const refresh = header()?.action;
  expect(refresh).toMatchObject({ label: 'accounts.backup.refresh', disabled: false,
    icon: { type: AppIcon, props: { name: 'refresh' } } });
  expect(controls().some(node => node.props.label === 'accounts.backup.refresh')).toBe(false);
  const selector = controls().find(node => node.type === MnemonicWordCountField)!;
  const field = MnemonicWordCountField(selector.props as React.ComponentProps<typeof MnemonicWordCountField>);
  expect(field.props).toMatchObject({ label: 'accounts.add.create.recoveryPhraseLength',
    options: [{ value: '24' }, { value: '12' }] });
  const pickerHarness = new SensitiveFlowHarness();
  const renderPicker = () => nodes(pickerHarness.render(() =>
    (field.type as (props: unknown) => React.ReactElement)(field.props),
  ));
  let picker = renderPicker();
  expect(picker.find(node => node.type === BottomSheet)?.props.visible).toBe(false);
  const trigger = picker.find(node => typeof node.props.accessibilityLabel === 'string' &&
    node.props.accessibilityLabel.startsWith('accounts.add.create.recoveryPhraseLength: '));
  expect(trigger?.props.accessibilityState).toMatchObject({ expanded: false, disabled: false });
  (trigger?.props.onPress as () => void)();
  picker = renderPicker();
  expect(picker.find(node => node.type === BottomSheet)?.props).toMatchObject({
    visible: true, title: 'accounts.add.create.recoveryPhraseLength',
  });
  const radio = picker.filter(node => node.props.accessibilityRole === 'radio');
  expect(radio.map(node => node.props.accessibilityState)).toEqual([
    { checked: false, disabled: false }, { checked: true, disabled: false },
  ]);
  (radio[0].props.onPress as () => void)();
  expect(renderPicker().find(node => node.type === BottomSheet)?.props.visible).toBe(false);
  d.render(); v.render();
  expect(v.outputs().map(output => output.read())).toEqual((traditionalMnemonic + ' ' + traditionalMnemonic).split(' '));
  pick('12');
  pickerHarness.unmount();
  v.press('backup.verify.start'); v.render();
  expect(header()?.action).toBeUndefined();
  refresh?.onPress(); // Late tap from the earlier screen must not open a credential prompt.
  expect(nodes(d.render()).some(node => node.type === PassphrasePrompt && node.props.visible)).toBe(false);
  v.press('backup.verify.showPhrase'); v.render();
  header()?.action?.onPress();
  d.authorize(passphrase);
  await settle(); d.render(); v.render();
  expect(f.generate.mock.calls.map(([data]) => data.strength)).toEqual([256, 128, 256, 128, 256, 128, 128]);
  expect(f.generate).toHaveBeenLastCalledWith(expect.objectContaining({ language: 'chinese_traditional', strength: 128 }));
  expect(v.outputs().map(output => output.read())).toEqual(traditionalMnemonic.split(' ').reverse());
  pick('24');
  expect(v.outputs().map(output => output.read())).toEqual((traditionalMnemonic + ' ' + traditionalMnemonic).split(' '));
  (controls().find(node => node.type === MnemonicLanguageField)!.props.onValueChange as (value: 'english') => void)('english');
  d.render(); v.render();
  expect(v.outputs().map(output => output.read())).toEqual((mnemonic + ' ' + mnemonic).split(' '));
  expect(f.repository.listAccounts()).toHaveLength(1);
  v.close(); d.close(); h.close();
});

function startFirstProtection(
  h: ReturnType<typeof screenHarness>, kind: EntryKind, method: ProtectedMethod, credential: string,
) {
  const firstRunChoices = { create: 'Create new wallet', secret: 'Import Stellar secret', mnemonic: 'Import recovery phrase' };
  const existingChoices = { create: 'accounts.add.create.title', secret: 'accounts.add.importSecret.title', mnemonic: 'accounts.add.importMnemonic.title' };
  h.press((kind === 'first-run' ? firstRunChoices : existingChoices)[method]); h.render();
  if (method === 'create') openGeneration(h);
  if (method === 'secret') h.field(kind === 'first-run' ? 'Stellar secret' : 'accounts.add.import.secret').type(SYNTHETIC_STELLAR_SECRET);
  if (method === 'mnemonic') h.field(kind === 'first-run' ? 'Recovery phrase' : 'accounts.add.import.mnemonic').type(mnemonic);
  h.field(kind === 'first-run' ? 'App passphrase' : 'accounts.add.newPassphrase').type(credential);
  h.field(kind === 'first-run' ? 'Confirm app passphrase' : 'accounts.add.confirmPassphrase').type(credential);
  h.render();
  const existingActions = { secret: 'accounts.add.importSecret.action', mnemonic: 'accounts.add.importMnemonic.action' };
  h.press(method === 'create' ? createContinue : kind === 'first-run' ? 'Continue' : existingActions[method]);
}

it.each([
  ['first-run', 'secret'], ['first-run', 'mnemonic'],
  ['existing-wallet', 'secret'], ['existing-wallet', 'mnemonic'],
] as const)('owns first protection across %s Create unmount and a replacement %s Import', async (kind, method) => {
  const f = realFirstProtectionFixture(kind);
  const oldComplete = jest.fn(), nextComplete = jest.fn(), nextRefresh = jest.fn();
  const first = mountProtectedEntry(kind, f.dependencies, oldComplete);
  startFirstProtection(first, kind, 'create', passphrase); await settle();
  first.close();
  const retiredState = JSON.stringify(first.h.states);
  const next = mountProtectedEntry(kind, f.dependencies, nextComplete, nextRefresh);
  startFirstProtection(next, kind, method, 'violet ocean above amber hills'); await settle();
  expect(f.generate).toHaveBeenCalledTimes(1);
  expect(f.protectSecret).not.toHaveBeenCalled();
  expect(f.protectMnemonic).not.toHaveBeenCalled();
  expect(f.verify).not.toHaveBeenCalled();

  f.generation.resolve(f.generated); await settle();
  const retiredTree = next.render();
  expect(nodes(retiredTree).some(node => node.type === PendingMnemonicBackupScreen || node.type === DraftMnemonicBackup)).toBe(false);
  expect(f.repository.listSigners()).toHaveLength(0);
  expect(JSON.stringify(next.h.states)).not.toContain('violet ocean above amber hills');
  expect(JSON.stringify(next.h.states)).not.toContain(SYNTHETIC_STELLAR_SECRET);
  expect(JSON.stringify(next.h.states)).not.toContain(mnemonic);
  expect(JSON.stringify(first.h.states)).toBe(retiredState);
  expect(oldComplete).not.toHaveBeenCalled();
  expect(nextComplete).not.toHaveBeenCalled();
  expect(nextRefresh).toHaveBeenCalledTimes(kind === 'existing-wallet' ? 1 : 0);
  expect(f.protectSecret).not.toHaveBeenCalled();
  expect(f.protectMnemonic).not.toHaveBeenCalled();
  next.close();
});

it.each(['first-run', 'existing-wallet'] as const)('reconciles %s Import unmount before a replacement Create without repeating old navigation', async kind => {
  const f = realFirstProtectionFixture(kind);
  const oldComplete = jest.fn(), nextComplete = jest.fn(), nextRefresh = jest.fn();
  const first = mountProtectedEntry(kind, f.dependencies, oldComplete);
  startFirstProtection(first, kind, 'secret', passphrase); await settle();
  first.close();
  const next = mountProtectedEntry(kind, f.dependencies, nextComplete, nextRefresh);
  startFirstProtection(next, kind, 'create', 'violet ocean above amber hills'); await settle();
  expect(f.generate).not.toHaveBeenCalled();
  f.importing.resolve(f.imported); await settle(); next.render();
  expect(f.repository.listSigners()).toHaveLength(1);
  expect(f.repository.listSigners()[0].backupState).toBe('not-required');
  expect(f.generate).not.toHaveBeenCalled();
  expect(oldComplete).not.toHaveBeenCalled();
  expect(nextComplete).toHaveBeenCalledTimes(kind === 'first-run' ? 1 : 0);
  expect(nextRefresh).toHaveBeenCalledTimes(kind === 'existing-wallet' ? 1 : 0);
  next.close();
});

it.each([
  ['first-run', false], ['first-run', true],
  ['existing-wallet', false], ['existing-wallet', true],
] as const)('publishes %s Import settlement once to its current owner or idle replacement, retired=%s', async (kind, retired) => {
  const f = realFirstProtectionFixture(kind);
  const firstComplete = jest.fn(), firstRefresh = jest.fn(), nextComplete = jest.fn(), nextRefresh = jest.fn();
  const first = mountProtectedEntry(kind, f.dependencies, firstComplete, firstRefresh);
  startFirstProtection(first, kind, 'secret', passphrase); await settle();
  let next: ReturnType<typeof screenHarness> | undefined;
  if (retired) {
    first.close();
    next = mountProtectedEntry(kind, f.dependencies, nextComplete, nextRefresh);
  }
  f.importing.resolve(f.imported); await settle();
  expect(f.protectSecret).toHaveBeenCalledTimes(1);
  expect(firstComplete).toHaveBeenCalledTimes(retired ? 0 : 1);
  expect(firstRefresh).toHaveBeenCalledTimes(!retired && kind === 'existing-wallet' ? 1 : 0);
  expect(nextComplete).toHaveBeenCalledTimes(retired && kind === 'first-run' ? 1 : 0);
  expect(nextRefresh).toHaveBeenCalledTimes(retired && kind === 'existing-wallet' ? 1 : 0);
  if (next) next.close();
  else first.close();
});

it.each(['first-run', 'existing-wallet'] as const)('discards an unmounted %s generation before any record is saved', async kind => {
  const f = realCreateFixture(kind);
  const complete = jest.fn();
  const h = mountProtectedEntry(kind, f.dependencies, complete);
  startWalletBackedCreate(h, kind);
  await settle();
  expect(f.generate).toHaveBeenCalledTimes(1);
  h.close();
  const retiredState = JSON.stringify(h.h.states);
  const replacement = mountProtectedEntry(kind, f.dependencies, complete);
  f.generation.resolve(f.generated); await settle();
  expect(JSON.stringify(h.h.states)).toBe(retiredState);
  expect(f.generate).toHaveBeenCalledTimes(1);
  expect(f.repository.listSigners().filter(value => value.backupState === 'pending')).toHaveLength(0);
  expect(nodes(replacement.render()).some(node => node.type === DraftMnemonicBackup || node.type === PendingMnemonicBackupScreen)).toBe(false);
  expect(complete).not.toHaveBeenCalled();
  replacement.close();
});

it.each(['first-run', 'existing-wallet'] as const)('allows an explicit %s generation retry after a retired failure', async kind => {
  const f = realCreateFixture(kind);
  const done = jest.fn();
  const old = mountProtectedEntry(kind, f.dependencies, done);
  startWalletBackedCreate(old, kind); await settle();
  old.close();
  f.generation.reject(new Error('native-generation-failed')); await settle();
  const current = mountProtectedEntry(kind, f.dependencies, done);
  startWalletBackedCreate(current, kind); await settle();
  expect(f.generate.mock.calls.map(([data]) => data.strength)).toEqual([256, 256, 128, 256, 128, 256, 128]);
  expect(nodes(current.render()).some(node => node.type === DraftMnemonicBackup)).toBe(true);
  expect(f.repository.listSigners().some(value => value.backupState === 'pending')).toBe(false);
  expect(done).not.toHaveBeenCalled();
  current.close();
});

it.each(['first-run', 'existing-wallet'] as const)('keeps the selected verified %s record recoverable if completion fails', async kind => {
  const f = realCreateFixture(kind);
  const done = jest.fn(() => { throw new Error('completion-failed'); });
  const h = mountProtectedEntry(kind, f.dependencies, done);
  startWalletBackedCreate(h, kind); await settle(); f.generation.resolve(f.generated); await settle();
  const d = mountDraft(h);
  const v = d.verifier();
  expect(f.repository.listSigners().some(value => value.backupState === 'pending')).toBe(false);
  await v.verify(); await settle();
  expect(done).toHaveBeenCalledTimes(1);
  const persisted = f.repository.listSigners().find(value => value.publicKey === 'GDRAFT1');
  if (kind === 'first-run') {
    expect(persisted?.backupState).toBe('pending');
    expect(h.render().type).toBe(PendingMnemonicBackupScreen);
  } else {
    expect(persisted?.backupState).toBe('confirmed');
    expect(h.render().type).not.toBe(PendingMnemonicBackupScreen);
    expect(nodes(h.root()).find(node => node.props.label === 'common.retry')).toBeDefined();
  }
  v.close(); d.close(); h.close();
});

it.each(['back', 'blur', 'background'] as const)('clears an unconfirmed creation draft on %s without creating a pending record', async exit => {
  const f = realCreateFixture('first-run');
  const done = jest.fn();
  const h = mountProtectedEntry('first-run', f.dependencies, done);
  startWalletBackedCreate(h, 'first-run');
  await settle(); f.generation.resolve(f.generated); await settle();
  expect(nodes(h.render()).some(node => node.type === DraftMnemonicBackup)).toBe(true);
  if (exit === 'back') h.back();
  if (exit === 'blur') { h.h.blur(); h.h.focus(); }
  if (exit === 'background') { lifecycle.change('inactive'); lifecycle.change('active'); }
  expect(nodes(h.render()).some(node => node.type === DraftMnemonicBackup || node.type === PendingMnemonicBackupScreen)).toBe(false);
  expect(f.repository.listSigners()).toHaveLength(0);
  expect(done).not.toHaveBeenCalled();
  h.close();
});

it('saves the first generated signer as usable yet unverified and keeps completion explicit', async () => {
  const f = realCreateFixture('first-run');
  const done = jest.fn();
  const h = mountProtectedEntry('first-run', f.dependencies, done);
  startWalletBackedCreate(h, 'first-run');
  await settle(); f.generation.resolve(f.generated); await settle();
  const d = mountDraft(h), v = d.verifier();
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({ kind: 'onboarding' });
  const phrase = v.render();
  const visible = nodes(phrase);
  expect(visible.findIndex(node => node.props.children === 'accounts.backup.useWarning')).toBeLessThan(
    visible.findIndex(node => node.props.label === 'accounts.backup.later'),
  );
  expect(visible.some(node => node.props.children === 'accounts.backup.useWarning')).toBe(true);
  await v.press('accounts.backup.later'); await settle();
  const [saved] = f.repository.listAccounts();
  const [protectedSigner] = f.repository.listSigners();
  expect(saved.address).toBe('GDRAFT1');
  expect(protectedSigner).toMatchObject({ publicKey: saved.address, kind: 'protected-software',
    envelopeJson: '{opaque-1}', backupState: 'deferred' });
  expect(f.repository.isWatchOnly(saved.id)).toBe(false);
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({
    kind: 'ready', accounts: [saved], deferredBackupAccountIds: [saved.id],
  });
  expect(done).toHaveBeenCalledTimes(1);
  await completeMnemonicBackup(f.dependencies, protectedSigner.id, jest.fn());
  expect(f.repository.getSigner(protectedSigner.id)).toMatchObject({ ...protectedSigner, backupState: 'confirmed' });
  expect(resolveOnboardingBootstrap(f.dependencies)).toEqual({ kind: 'ready', accounts: [saved] });
  v.close(); d.close(); h.close();
});

it('does not save a first recovery draft through a Verify later action retained after Back', async () => {
  const f = realCreateFixture('first-run');
  const done = jest.fn();
  const h = mountProtectedEntry('first-run', f.dependencies, done);
  startWalletBackedCreate(h, 'first-run');
  await settle(); f.generation.resolve(f.generated); await settle();
  const d = mountDraft(h), v = d.verifier();
  const action = nodes(v.render()).find(node => node.props.label === 'accounts.backup.later')!;
  d.back(); h.render();
  await (action.props.onPress as () => Promise<boolean>)(); await settle();
  expect(f.repository.listAccounts()).toHaveLength(0);
  expect(f.repository.listSigners()).toHaveLength(0);
  expect(done).not.toHaveBeenCalled();
  v.close(); d.close(); h.close();
});

it('does not save a first deferred account if the app backgrounds during the final SDK read', async () => {
  const f = realCreateFixture('first-run');
  const done = jest.fn();
  const h = mountProtectedEntry('first-run', f.dependencies, done);
  startWalletBackedCreate(h, 'first-run');
  await settle(); f.generation.resolve(f.generated); await settle();
  const d = mountDraft(h), v = d.verifier();
  const parse = deferred<Awaited<ReturnType<FresnicaSdkPort['parseAccount']>>>();
  f.dependencies.sdk.parseAccount = jest.fn(() => parse.promise);
  const saving = v.press('accounts.backup.later');
  await settle();
  expect(f.dependencies.sdk.parseAccount).toHaveBeenCalledWith('GDRAFT1');
  lifecycle.change('background');
  parse.resolve({ kind: 'classic', address: 'GDRAFT1', publicKey: 'GDRAFT1' });
  await saving; await settle();
  expect(f.repository.listAccounts()).toHaveLength(0);
  expect(f.repository.listSigners()).toHaveLength(0);
  expect(done).not.toHaveBeenCalled();
  v.close(); d.close(); h.close();
});

it('retries first deferred activation without requiring verification or replacing its signer', async () => {
  const f = realCreateFixture('first-run');
  const done = jest.fn().mockImplementationOnce(() => { throw new Error('activation temporarily failed'); });
  const h = mountProtectedEntry('first-run', f.dependencies, done);
  startWalletBackedCreate(h, 'first-run');
  await settle(); f.generation.resolve(f.generated); await settle();
  const d = mountDraft(h), v = d.verifier();
  await v.press('accounts.backup.later');
  const [saved] = f.repository.listSigners();
  expect(saved.backupState).toBe('deferred');
  expect(h.render().type).not.toBe(PendingMnemonicBackupScreen);
  h.press('common.retry');
  expect(done).toHaveBeenCalledTimes(2);
  expect(f.repository.listSigners()).toEqual([saved]);
  v.close(); d.close(); h.close();
});

it('selects the new account on Verify later without altering an older draft', async () => {
  const f = realCreateFixture('existing-wallet');
  const oldAccount = { ...account, id: 'old-draft', address: 'GOLD' };
  const oldSigner = { ...signer, id: 'old-draft-signer', publicKey: oldAccount.address };
  f.repository.createAccountWithSigner({ account: oldAccount, signer: oldSigner, attachedAt: now });
  const complete = jest.fn();
  const h = mountProtectedEntry('existing-wallet', f.dependencies, complete);
  expect(nodes(h.render()).some(node => node.props.children === 'accounts.add.intro')).toBe(false);
  startWalletBackedCreate(h, 'existing-wallet');
  await settle(); f.generation.resolve(f.generated); await settle();
  const d = mountDraft(h);
  const v = d.verifier();
  const node = nodes(d.render()).find(element => element.type === MnemonicBackupVerification);
  const select = nodes(node?.props.beforePhrase as React.ReactNode).find(element => element.type === MnemonicWordCountField);
  (select?.props.onValueChange as (value: '12') => void)('12');
  d.render();
  v.close();
  const chosen = d.verifier();
  await chosen.press('accounts.backup.later');
  expect(f.repository.listSigners().filter(value => value.backupState === 'deferred').map(record => record.publicKey)).toEqual(['GDRAFT2']);
  const bootstrap = resolveOnboardingBootstrap(f.dependencies);
  expect(bootstrap).toMatchObject({ kind: 'ready', accounts: expect.arrayContaining([expect.objectContaining({ address: 'GDRAFT2' })]) });
  expect(complete).toHaveBeenCalledWith(f.repository.listAccounts().find(value => value.address === 'GDRAFT2')?.id);
  expect(complete).toHaveBeenCalledTimes(1);
  expect(f.repository.getSigner(oldSigner.id)).toEqual(oldSigner);
  expect(f.repository.getAccount(oldAccount.id)).toEqual(oldAccount);
  chosen.close(); d.close(); h.close();
});

it('reopens a saved unfinished account without offering to skip or delete its backup', async () => {
  const f = fixture();
  f.persist();
  const h = screenHarness(() => PendingMnemonicBackupScreen({
    appearance: 'account', dependencies: f.dependencies, signerId: signer.id,
    onBack: jest.fn(), onComplete: jest.fn(),
  }));
  expect(nodes(h.root()).some(node => ['accounts.backup.later', 'accounts.backup.abandon']
    .includes(String(node.props.label)))).toBe(false);
  h.press('Reveal recovery phrase');
  await h.authorize(passphrase);
  expect(nodes(h.render()).some(node => node.type === MnemonicBackupVerification)).toBe(true);
  expect(nodes(h.root()).some(node => ['accounts.backup.later', 'accounts.backup.abandon']
    .includes(String(node.props.label)))).toBe(false);
  expect(f.repository.getSigner(signer.id)?.backupState).toBe('pending');
  h.close();
});

it('can retry selecting an already saved Verify later account without generating, revealing or saving again', async () => {
  const f = realCreateFixture('existing-wallet');
  const complete = jest.fn().mockRejectedValueOnce(new Error('default-write-failed')).mockResolvedValue(undefined);
  const h = mountProtectedEntry('existing-wallet', f.dependencies, complete);
  startWalletBackedCreate(h, 'existing-wallet');
  await settle(); f.generation.resolve(f.generated); await settle();
  const d = mountDraft(h);
  const v = d.verifier();
  await v.press('accounts.backup.later');
  h.render();
  expect(complete).toHaveBeenCalledTimes(1);
  expect(nodes(h.root()).some(node => node.type === PendingMnemonicBackupScreen)).toBe(false);
  await h.press('common.retry');
  expect(complete).toHaveBeenCalledTimes(2);
  expect(complete.mock.calls[1]).toEqual(complete.mock.calls[0]);
  expect(f.repository.listSigners().filter(record => record.backupState === 'deferred')).toHaveLength(1);
  v.close(); d.close(); h.close();
});

it('opens verification directly from account backup and returns without revealing on cancel', () => {
  const f = fixture(); f.persist();
  const onBack = jest.fn();
  const h = screenHarness(() => PendingMnemonicBackupScreen({
    dependencies: f.dependencies, signerId: signer.id, promptOnEntry: true, onBack, onComplete: jest.fn(),
  }));
  const prompt = h.authorization();
  expect(prompt.verification).toBe(true);
  prompt.onCancel();
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(f.reveal).not.toHaveBeenCalled();
  expect(nodes(h.render()).find(node => node.type === PassphrasePrompt)?.props.visible).toBe(false);
  h.close();
});

it('clears failed reveal input, accepts a fresh retry, and ignores a late result after signer replacement', async () => {
  const f = fixture(); f.persist();
  let target = signer.id;
  const onComplete = jest.fn();
  const h = screenHarness(() => PendingMnemonicBackupScreen({ dependencies: f.dependencies, signerId: target, onComplete }));
  f.reveal.mockRejectedValueOnce(new Error('wrong-passphrase'));
  h.press('Reveal recovery phrase');
  const firstInput = h.enterPassphrase('wrong-passphrase');
  await firstInput.verify(); h.render();
  expect(firstInput.read()).toBe('');
  expect(h.authorization().error).toBeTruthy();
  let finish!: (value: unknown) => void;
  f.reveal.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = h.authorize(passphrase);
  target = 'replacement-signer'; h.render();
  finish({ kind: 'mnemonic', mnemonic }); await pending; h.render();
  expect(nodes(h.root()).some(node => node.type === MnemonicBackupVerification)).toBe(false);
  expect(JSON.stringify(h.h.states)).not.toContain(mnemonic);
  expect(onComplete).not.toHaveBeenCalled();
  expect(f.repository.getSigner(signer.id)?.backupState).toBe('pending');
  h.close();
});

it('consumes imported private keys and mnemonic/passphrase inputs before the feature operation', async () => {
  const f = fixture();
  const onComplete = jest.fn();
  const first = screenHarness(() => OnboardingScreen({ dependencies: f.dependencies, onComplete }));
  first.press('Import Stellar secret'); first.render();
  first.field('Stellar secret').type(SYNTHETIC_STELLAR_SECRET);
  first.field('App passphrase').type(passphrase); first.field('Confirm app passphrase').type(passphrase); first.render();
  jest.mocked(runSecretImportOnboarding).mockImplementation(async (_deps, input) => {
    expect(input.secret).toBe(SYNTHETIC_STELLAR_SECRET);
    expect(first.field('Stellar secret').native.read()).toBe('');
    expect(first.field('App passphrase').native.read()).toBe('');
    return { account: { account, signer }, state: { step: 'complete' } };
  });
  first.press('Continue'); await settle();
  expect(onComplete).toHaveBeenCalledTimes(1);
  first.close();

  const added = screenHarness(() => AddAccountScreen({ dependencies: f.dependencies,
    onCreatedAccountReady: jest.fn(), onAccountPersisted: jest.fn(), onWatchOnlyComplete: jest.fn(), onCancel: jest.fn() }));
  added.press('accounts.add.importMnemonic.title'); added.render();
  added.field('accounts.add.import.mnemonic').type(mnemonic);
  added.field('accounts.add.import.mnemonicPassphrase').type('mnemonic-only-password');
  added.field('accounts.add.newPassphrase').type(passphrase);
  added.field('accounts.add.confirmPassphrase').type(passphrase); added.render();
  jest.mocked(importExistingWalletAccount).mockImplementation(async (_deps, input) => {
    expect(input).toMatchObject({ mnemonic, mnemonicPassphrase: 'mnemonic-only-password', appPassphrase: passphrase });
    for (const key of ['accounts.add.import.mnemonic', 'accounts.add.import.mnemonicPassphrase', 'accounts.add.newPassphrase']) {
      expect(added.field(key).native.read()).toBe('');
    }
    return { account: { account, signer }, systemAuthRegistration: 'not-configured' };
  });
  await added.press('accounts.add.importMnemonic.action');
  expect(importExistingWalletAccount).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(added.h.states)).not.toContain(mnemonic);
  expect(JSON.stringify(added.h.states)).not.toContain('mnemonic-only-password');
  added.close();
});

it('pins existing-wallet mnemonic import through its password prompt and retires a late recovery edit', async () => {
  const f = fixture();
  f.repository.createSigner({ ...signer, id: 'existing-signer', backupState: 'confirmed' });
  const complete = jest.fn();
  const h = mountProtectedEntry('existing-wallet', f.dependencies, complete);
  h.press('accounts.add.importMnemonic.title'); h.render();
  h.field('accounts.add.import.mnemonic').type(mnemonic);
  const bip39 = ' separate  BIP39 phrase ';
  h.field('accounts.add.import.mnemonicPassphrase').type(bip39);
  h.render();
  // Capture the underlying native text event while editable; the modal normally prevents edits.
  const lateEdit = h.field('accounts.add.import.mnemonicPassphrase').inputProps().onChangeText!;
  h.press('accounts.add.importMnemonic.action');
  const oldPrompt = h.authorization();
  expect(importExistingWalletAccount).not.toHaveBeenCalled();
  const consume = jest.fn(() => passphrase);
  oldPrompt.inputRef.current = { clear: jest.fn(), consume };
  lateEdit('late edited phrase');
  oldPrompt.onConfirm();
  expect(consume).not.toHaveBeenCalled();
  expect(importExistingWalletAccount).not.toHaveBeenCalled();
  expect(nodes(h.render()).find(node => node.type === PassphrasePrompt)?.props.visible).toBe(false);

  h.field('accounts.add.import.mnemonicPassphrase').type(bip39);
  h.render();
  h.press('accounts.add.importMnemonic.action');
  h.authorization().onCancel();
  expect(h.field('accounts.add.import.mnemonic').native.read()).toBe(mnemonic);
  expect(importExistingWalletAccount).not.toHaveBeenCalled();
  h.render();
  h.press('accounts.add.importMnemonic.action');
  jest.mocked(importExistingWalletAccount).mockImplementationOnce(async (_deps, input) => {
    expect(input).toMatchObject({ kind: 'mnemonic', mnemonic, mnemonicPassphrase: bip39, appPassphrase: passphrase });
    expect(h.field('accounts.add.import.mnemonic').native.read()).toBe('');
    expect(h.field('accounts.add.import.mnemonicPassphrase').native.read()).toBe('');
    return { account: { account, signer }, systemAuthRegistration: 'not-configured' };
  });
  h.authorize(passphrase);
  await settle();
  expect(importExistingWalletAccount).toHaveBeenCalledTimes(1);
  expect(complete).toHaveBeenCalledWith(account.id);
  expect(JSON.stringify(h.h.states)).not.toContain(passphrase);
  expect(JSON.stringify(h.h.states)).not.toContain(bip39);
  h.close();
});

it.each(['first-run', 'existing-wallet'] as const)('reconciles a retired %s import from public persistence without reviving its secrets or changing an old default', async kind => {
  const f = fixture();
  const refreshed = jest.fn();
  const selected = jest.fn();
  let finish!: () => void;
  const imported = { account: { account, signer: { ...signer, backupState: 'not-required' as const } },
    systemAuthRegistration: 'not-configured' as const };
  const waitForImport = () => new Promise<typeof imported>(resolve => {
    finish = () => {
      f.repository.createAccountWithSigner({ account, signer: imported.account.signer, attachedAt: now });
      resolve(imported);
    };
  });
  jest.mocked(importExistingWalletAccount).mockImplementation(waitForImport);
  jest.mocked(runSecretImportOnboarding).mockImplementation(async () => ({
    ...await waitForImport(), state: { step: 'complete' },
  }));
  const h = screenHarness(() => kind === 'first-run'
    ? OnboardingScreen({ dependencies: f.dependencies, onComplete: refreshed })
    : AddAccountScreen({ dependencies: f.dependencies, onCreatedAccountReady: selected,
      onAccountPersisted: refreshed, onWatchOnlyComplete: jest.fn(), onCancel: jest.fn() }));
  h.press(kind === 'first-run' ? 'Import Stellar secret' : 'accounts.add.importSecret.title'); h.render();
  h.field(kind === 'first-run' ? 'Stellar secret' : 'accounts.add.import.secret').type(SYNTHETIC_STELLAR_SECRET);
  h.field(kind === 'first-run' ? 'App passphrase' : 'accounts.add.newPassphrase').type(passphrase);
  h.field(kind === 'first-run' ? 'Confirm app passphrase' : 'accounts.add.confirmPassphrase').type(passphrase);
  h.render();
  h.press(kind === 'first-run' ? 'Continue' : 'accounts.add.importSecret.action');
  h.h.blur(); h.h.focus();
  finish(); await settle(); h.render();
  expect(resolveOnboardingBootstrap(f.dependencies).kind).toBe('ready');
  expect(refreshed).toHaveBeenCalledTimes(1);
  expect(selected).not.toHaveBeenCalled();
  expect(JSON.stringify(h.h.states)).not.toContain(SYNTHETIC_STELLAR_SECRET);
  h.close();
});

it.each(['mode-change', 'blur-return'] as const)('rejects a stale preparation continue after %s', async change => {
  const f = realCreateFixture('first-run');
  jest.mocked(runSecretImportOnboarding).mockResolvedValue({
    account: { account, signer }, state: { step: 'complete' },
  });
  const h = screenHarness(() => OnboardingScreen({ dependencies: f.dependencies, onComplete: jest.fn() }));
  h.press('Create new wallet'); openGeneration(h);
  h.field('App passphrase').type(passphrase); h.field('Confirm app passphrase').type(passphrase); h.render();
  const oldContinue = h.callback(createContinue);
  oldContinue(); await settle();
  if (change === 'mode-change') {
    h.back(); h.render();
    h.back(); h.render();
    h.press('Import Stellar secret'); h.render();
  } else {
    h.h.blur(); h.h.focus();
  }
  f.generation.reject(new Error('retired-create-rejected')); await settle(); h.render();
  if (change === 'mode-change') h.field('Stellar secret').type(SYNTHETIC_STELLAR_SECRET);
  h.field('App passphrase').type(passphrase); h.field('Confirm app passphrase').type(passphrase); h.render();
  const freshContinue = h.callback(change === 'mode-change' ? 'Continue' : createContinue);
  oldContinue(); await settle();
  expect(f.generate).toHaveBeenCalledTimes(1);
  expect(runSecretImportOnboarding).not.toHaveBeenCalled();
  expect(h.field('App passphrase').native.read()).toBe(passphrase);
  freshContinue(); await settle();
  if (change === 'mode-change') expect(runSecretImportOnboarding).toHaveBeenCalledTimes(1);
  else expect(f.generate).toHaveBeenCalledTimes(7);
  h.close();
});

it('keeps the account resume variant through a passphrase-protected reveal', async () => {
  const f = fixture();
  f.persist();
  const onComplete = jest.fn();
  const h = screenHarness(() => PendingMnemonicBackupScreen({
    appearance: 'account', dependencies: f.dependencies, signerId: signer.id, onComplete,
  }));
  const all = nodes(h.root());
  expect(all.some(node => node.type === CenteredPageHeader && node.props.title === 'onboarding.finishBackup')).toBe(true);
  expect(all.some(node => node.type === SensitiveTextInput)).toBe(false);
  expect(all.find(node => node.type === PassphrasePrompt)?.props.visible).toBe(false);
  expect(all.find(node => node.type === NativeButton && node.props.label === 'Reveal recovery phrase')?.props.disabled).toBe(false);
  h.press('Reveal recovery phrase');
  await h.authorize(passphrase);
  const reveal = h.render();
  expect(f.reveal).toHaveBeenCalledWith(expect.objectContaining({ freshAppPassphrase: passphrase }));
  expect(h.verifier().outputs().map(output => output.read())).toEqual(mnemonic.split(' '));
  const verifier = nodes(reveal).find(node => node.type === MnemonicBackupVerification);
  expect(verifier?.props.appearance).toBe('account');
  expect(verifier?.props.beforePhrase).toBeUndefined();
  expect(verifier?.props.onVerifyLater).toBeUndefined();
  expect(nodes(reveal).find(node => node.type === CenteredPageHeader)?.props.action).toBeUndefined();
  expect(JSON.stringify(reveal)).not.toContain(mnemonic);
  expect(onComplete).not.toHaveBeenCalled();
  h.close();
});

it('uses first-run Back to leave the unwritten draft with one screenshot and write-down warning', async () => {
  const f = realCreateFixture('first-run');
  const complete = jest.fn();
  let hardwareBack: (() => boolean | null | undefined) | undefined;
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    hardwareBack = () => handler({} as Parameters<typeof handler>[0]);
    return { remove: jest.fn() };
  });
  const h = mountProtectedEntry('first-run', f.dependencies, complete);
  startWalletBackedCreate(h, 'first-run');
  await settle(); f.generation.resolve(f.generated); await settle();
  const initialBackup = h.render();
  expect(nodes(initialBackup).some(node => node.type === DraftMnemonicBackup)).toBe(true);
  expect(nodes(initialBackup).some(node => node.type === PendingMnemonicDraftExit)).toBe(false);
  const d = mountDraft(h), verifier = d.verifier();
  expect(nodes(d.root()).find(node => node.type === CenteredPageHeader)?.props)
    .toMatchObject({ title: 'accounts.add.backup.title', compact: true });
  const phrase = verifier.render();
  expect(nodes(phrase).filter(node => node.props.children === 'backup.verify.presentationHint')).toHaveLength(1);
  expect(nodes(phrase).filter(node => node.type === AppIcon && node.props.name === 'cameraOff')).toHaveLength(1);
  expect(hardwareBack?.()).toBe(true);
  expect(nodes(h.render()).some(node => node.type === DraftMnemonicBackup)).toBe(false);
  expect(f.repository.listSigners()).toHaveLength(0);
  expect(complete).not.toHaveBeenCalled();
  verifier.close(); d.close(); h.close();
});

it.each(['blur', 'background'] as const)('requires the shared passphrase and ignores duplicate or retired legacy discard on %s', async cause => {
  const f = fixture();
  f.persist();
  f.repository.createAccountWithSigner({
    account: { ...account, id: 'verified', address: 'GVERIFIED' },
    signer: { ...signer, id: 'verified-signer', publicKey: 'GVERIFIED', backupState: 'confirmed' },
    attachedAt: now,
  });
  const loading = deferred<boolean>();
  const readInactive = jest.fn(() => loading.promise);
  const verify = jest.fn().mockResolvedValue(true);
  f.dependencies.sdk.verifyProtectedSignerPassphrase = verify;
  f.dependencies.sdk.hasSystemAuthDomain = jest.fn().mockResolvedValue(false);
  const onDiscarded = jest.fn();
  const h = new SensitiveFlowHarness();
  const render = () => h.render(() => PendingMnemonicDraftExit({
    dependencies: stableDependencies,
    draft: { accountId: account.id, signerId: signer.id, signerPublicKey: signer.publicKey },
    disabled: false, optionsVisible: true, onCloseOptions: jest.fn(), onDiscarded,
  }));
  const stableDependencies = { ...f.dependencies, readInactivePendingMnemonicDraft: readInactive };
  const action = (root: React.ReactNode, label: string) => nodes(root).find(node =>
    node.props.label === label && typeof node.props.onPress === 'function',
  );
  const initial = render();
  expect(action(initial, 'accounts.backup.later')).toBeUndefined();
  expect(f.repository.getAccount(account.id)).toBeDefined();
  expect(readInactive).not.toHaveBeenCalled();
  (action(initial, 'accounts.backup.abandon')!.props.onPress as () => void)();
  let confirmation = render();
  const prompt = nodes(confirmation).find(node => node.type === PassphrasePrompt);
  expect(prompt?.props).toMatchObject({ destructive: true, hasValue: false,
    confirmLabel: 'accounts.backup.abandon', description: 'accounts.backup.abandonWarning' });
  const clear = jest.fn();
  (prompt!.props.inputRef as React.RefObject<PassphraseInputHandle | null>).current = {
    clear, consume: () => passphrase,
  };
  (prompt!.props.onPresenceChange as (present: boolean) => void)(true);
  confirmation = render();
  const approve = nodes(confirmation).find(node => node.type === PassphrasePrompt)!.props.onConfirm as () => Promise<void>;
  const waiting = approve();
  await settle();
  const another = approve();
  expect(verify).toHaveBeenCalledTimes(1);
  if (cause === 'blur') h.blur();
  else lifecycle.change('background');
  loading.resolve(true);
  await waiting;
  await another;
  expect(clear).toHaveBeenCalled();
  expect(f.repository.getAccount(account.id)).toBeDefined();
  expect(onDiscarded).not.toHaveBeenCalled();
  h.unmount();
});

it('retires an old reveal callback on owner replacement and schedules a usable public render for the new scope', async () => {
  const first = fixture(), next = fixture();
  first.persist(); next.persist();
  let dependencies = first.dependencies;
  const h = screenHarness(() => PendingMnemonicBackupScreen({ dependencies, signerId: signer.id, onComplete: jest.fn() }));
  h.press('Reveal recovery phrase');
  const oldReveal = h.enterPassphrase(passphrase).verify;
  h.h.blur(); h.h.focus(); h.render();
  const before = JSON.stringify(h.h.states);
  dependencies = next.dependencies;
  h.render();
  expect(JSON.stringify(h.h.states)).not.toBe(before);
  h.render();
  h.press('Reveal recovery phrase');
  const fresh = h.enterPassphrase('fresh-replacement-passphrase');
  await oldReveal();
  expect(first.reveal).not.toHaveBeenCalled();
  expect(next.reveal).not.toHaveBeenCalled();
  expect(fresh.read()).toBe('fresh-replacement-passphrase');
  await fresh.verify();
  expect(next.reveal).toHaveBeenCalledWith(expect.objectContaining({ freshAppPassphrase: 'fresh-replacement-passphrase' }));
  expect(next.reveal).toHaveBeenCalledTimes(1);
  h.close();
});

it.each([
  ['first-run', 'pending'], ['first-run', 'empty'],
  ['existing-wallet', 'pending'], ['existing-wallet', 'empty'],
] as const)('retains only the current %s repository’s %s state when old preparation settles', async (kind, currentState) => {
  const old = realCreateFixture('first-run'), next = fixture();
  if (currentState === 'pending') next.persist();
  let dependencies = old.dependencies;
  const complete = jest.fn();
  const h = screenHarness(() => kind === 'first-run'
    ? OnboardingScreen({ dependencies, onComplete: complete })
    : AddAccountScreen({ dependencies, onCreatedAccountReady: complete, onAccountPersisted: jest.fn(),
      onWatchOnlyComplete: jest.fn(), onCancel: jest.fn() }));
  startFirstProtection(h, kind, 'create', passphrase);
  await settle();
  dependencies = next.dependencies; h.render();
  old.generation.resolve(old.generated); await settle();
  const root = h.render();
  expect(old.repository.listSigners()).toHaveLength(0);
  expect(complete).not.toHaveBeenCalled();
  expect(nodes(root).some(node => node.type === DraftMnemonicBackup)).toBe(false);
  if (currentState === 'pending') expect(root.type).toBe(PendingMnemonicBackupScreen);
  else expect(nodes(root).some(node => node.type === PendingMnemonicBackupScreen)).toBe(false);
  h.close();
});

it.each(['first-run', 'existing-wallet'] as const)('clears a legacy %s pending identity when the repository is replaced', async kind => {
  const old = fixture(), next = fixture();
  old.persist();
  let dependencies = old.dependencies;
  const complete = jest.fn();
  const h = screenHarness(() => kind === 'first-run'
    ? OnboardingScreen({ dependencies, onComplete: complete })
    : AddAccountScreen({ dependencies, onCreatedAccountReady: complete, onAccountPersisted: jest.fn(),
      onWatchOnlyComplete: jest.fn(), onCancel: jest.fn() }));
  h.h.focus();
  const pending = h.render();
  expect(pending.type).toBe(PendingMnemonicBackupScreen);
  const recovery = screenHarness(() => PendingMnemonicBackupScreen(pending.props as React.ComponentProps<typeof PendingMnemonicBackupScreen>));
  let finishReveal!: (value: unknown) => void;
  old.reveal.mockImplementationOnce(() => new Promise(resolve => { finishReveal = resolve; }));
  recovery.press('Reveal recovery phrase');
  const revealing = recovery.authorize(passphrase);
  dependencies = next.dependencies; h.render();
  const current = h.render();
  expect(nodes(current).some(node => node.type === PendingMnemonicBackupScreen)).toBe(false);
  recovery.close();
  finishReveal({ kind: 'mnemonic', mnemonic }); await revealing;
  expect(complete).not.toHaveBeenCalled();
  expect(old.repository.getSigner(signer.id)?.backupState).toBe('pending');
  expect(new Set(next.repository.listSigners()).size).toBe(0);
  h.close();
});

it('drops a reveal from replaced dependencies and completes only the current repository pending identity', async () => {
  const old = fixture(), next = fixture(); old.persist();
  const currentAccount = { ...account, id: 'account-current', address: 'GCURRENT' };
  const currentSigner = { ...signer, id: 'signer-current', publicKey: 'GCURRENT' };
  next.repository.createAccountWithSigner({ account: currentAccount, signer: currentSigner, attachedAt: now });
  const currentWords = mnemonic.split(' ').reverse();
  next.reveal.mockResolvedValue({ kind: 'mnemonic', mnemonic: currentWords.join(' ') });
  let dependencies = old.dependencies;
  const oldComplete = jest.fn(), currentComplete = jest.fn();
  const h = screenHarness(() => PendingMnemonicBackupScreen({
    dependencies, signerId: dependencies === old.dependencies ? signer.id : currentSigner.id,
    onComplete: dependencies === old.dependencies ? oldComplete : currentComplete,
  }));
  let finishReveal!: (value: unknown) => void;
  old.reveal.mockImplementationOnce(() => new Promise(resolve => { finishReveal = resolve; }));
  h.press('Reveal recovery phrase');
  const revealing = h.authorize(passphrase);
  dependencies = next.dependencies; h.render(); h.render();
  finishReveal({ kind: 'mnemonic', mnemonic }); await revealing; h.render();
  expect(nodes(h.root()).some(node => node.type === MnemonicBackupVerification)).toBe(false);
  expect(oldComplete).not.toHaveBeenCalled();
  h.press('Reveal recovery phrase');
  await h.authorize('fresh-current-passphrase'); h.render();
  const current = h.verifier();
  expect(current.outputs().map(output => output.read())).toEqual(currentWords);
  await current.verify(currentWords.slice(0, 3));
  expect(currentComplete).toHaveBeenCalledTimes(1);
  expect(oldComplete).not.toHaveBeenCalled();
  expect(old.repository.getSigner(signer.id)?.backupState).toBe('pending');
  expect(next.repository.getSigner(currentSigner.id)?.backupState).toBe('confirmed');
  current.close(); h.close();
});

function typeFirstRunMnemonicImport(h: ReturnType<typeof screenHarness>, mnemonicPassphrase: string) {
  h.field('Recovery phrase').type(mnemonic);
  h.field('accounts.add.import.mnemonicPassphrase').type(mnemonicPassphrase);
  h.field('App passphrase').type(passphrase);
  h.field('Confirm app passphrase').type(passphrase);
}

it.each([
  ['  exact BIP39 passphrase  ', '429', ' spanish ', 429, 'spanish'],
  ['', '0', '', 0, undefined],
] as const)('previews and restores the first-run SDK identity once, with BIP39 phrase %p and index %p',
  async (bip39, index, language, expectedIndex, expectedLanguage) => {
    const f = realFirstProtectionFixture('first-run');
    const onComplete = jest.fn();
    const h = mountProtectedEntry('first-run', f.dependencies, onComplete);
    h.press('Import recovery phrase');
    h.render();
    typeFirstRunMnemonicImport(h, bip39);
    const typeOption = (label: string, value: string) => {
      const input = nodes(h.root()).find(node => node.props.label === label);
      (input?.props.onChangeText as (next: string) => void)(value);
    };
    typeOption('accounts.add.import.mnemonicIndex', index);
    typeOption('accounts.add.import.mnemonicLanguage', language);
    h.render();
    h.press('Continue');
    await settle();
    expect(f.protectMnemonic).toHaveBeenCalledTimes(1);
    expect(f.protectMnemonic).toHaveBeenCalledWith({
      mnemonic,
      mnemonicPassphrase: bip39,
      appPassphrase: passphrase,
      index: expectedIndex,
      language: expectedLanguage,
    });
    expect(h.field('Recovery phrase').native.read()).toBe('');
    expect(h.field('accounts.add.import.mnemonicPassphrase').native.read()).toBe('');
    expect(h.field('App passphrase').native.read()).toBe('');
    expect(f.repository.listAccounts()).toHaveLength(0);
    f.importing.resolve(f.imported);
    await settle();
    h.render();
    expect(nodes(h.root()).some(node => node.props.children === f.imported.signerPublicKey)).toBe(true);
    expect(JSON.stringify(h.h.states)).not.toContain(f.imported.envelopeJson);
    expect(JSON.stringify(h.h.states)).not.toContain(mnemonic);
    expect(f.repository.listSigners()).toHaveLength(0);
    expect(onComplete).not.toHaveBeenCalled();

    const approve = h.callback('onboarding.restoreReview.confirm');
    approve();
    approve();
    await settle();
    expect(f.protectMnemonic).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(f.repository.listAccounts()).toMatchObject([{ address: f.imported.signerPublicKey }]);
    expect(f.repository.listSigners()).toMatchObject([{
      publicKey: f.imported.signerPublicKey,
      envelopeJson: f.imported.envelopeJson,
    }]);
    h.close();
  }
);

it.each(['back', 'background', 'approve-then-background'] as const)(
  'does not write a first-run mnemonic review retired by %s',
  async reason => {
    const f = realFirstProtectionFixture('first-run');
    const h = mountProtectedEntry('first-run', f.dependencies, jest.fn());
    h.press('Import recovery phrase');
    h.render();
    typeFirstRunMnemonicImport(h, 'fixture BIP39');
    h.render();
    h.press('Continue');
    f.importing.resolve(f.imported);
    await settle();
    h.render();
    const staleApprove = h.callback('onboarding.restoreReview.confirm');
    if (reason === 'back') h.back();
    else {
      if (reason === 'approve-then-background') staleApprove();
      lifecycle.change('background');
      lifecycle.change('active');
    }
    staleApprove();
    await settle();
    expect(f.repository.listAccounts()).toHaveLength(0);
    expect(f.repository.listSigners()).toHaveLength(0);
    expect(JSON.stringify(h.h.states)).not.toContain(f.imported.signerPublicKey);
    h.close();
  },
);

it.each(['-1', '2.5', '2147483648', ''])('rejects invalid first-run mnemonic index %p before the SDK',
  async index => {
    const f = realFirstProtectionFixture('first-run');
    const h = mountProtectedEntry('first-run', f.dependencies, jest.fn());
    h.press('Import recovery phrase');
    h.render();
    typeFirstRunMnemonicImport(h, '');
    const field = nodes(h.root()).find(node => node.props.label === 'accounts.add.import.mnemonicIndex');
    (field?.props.onChangeText as (next: string) => void)(index);
    h.render();
    const before = nodes(h.root());
    expect(before.find(node => node.props.label === 'accounts.add.import.mnemonicIndex')?.props.fieldError)
      .toBe('accounts.add.import.invalidIndex');
    expect(before.find(node => node.props.label === 'Continue')?.props.disabled).toBe(true);
    h.press('Continue');
    await settle();
    expect(f.protectMnemonic).not.toHaveBeenCalled();
    expect(f.repository.listAccounts()).toHaveLength(0);
    h.close();
  },
);


it('opens the watch-only upgrade import choices, verifies a matching key, and keeps the existing account', async () => {
  const f = realCreateFixture('existing-wallet');
  const observed = { ...account, id: 'watch-only', address: 'G' + 'A'.repeat(55), label: 'Observed' };
  f.repository.createAccount(observed);
  const protectSecret = jest.fn(async () => ({ signerPublicKey: observed.address, envelopeJson: '{imported-envelope}' }));
  f.dependencies.sdk = { ...f.dependencies.sdk, protectSecret };
  const refreshed = jest.fn();
  const completed = jest.fn();
  const h = screenHarness(() => AddAccountScreen({
    dependencies: f.dependencies, watchOnlyUpgradeTarget: observed, onAccountPersisted: refreshed,
    onCreatedAccountReady: completed, onWatchOnlyComplete: jest.fn(), onCancel: jest.fn(),
  }));
  expect(JSON.stringify(h.root())).not.toContain('Create new wallet');
  expect(JSON.stringify(h.root())).not.toContain('Watch-only account');
  expect(JSON.stringify(h.root())).toContain(observed.address);
  h.press('accounts.add.importSecret.title'); h.render();
  h.field('accounts.add.import.secret').type(SYNTHETIC_STELLAR_SECRET); h.render();
  h.press('accounts.upgrade.action');
  expect(protectSecret).not.toHaveBeenCalled();
  h.authorize(passphrase);
  await settle(); h.render();
  expect(f.verify).toHaveBeenCalledTimes(1);
  expect(protectSecret).toHaveBeenCalledWith({
    secret: SYNTHETIC_STELLAR_SECRET, appPassphrase: passphrase, expectedSignerPublicKey: observed.address,
  });
  expect(f.repository.getAccount(observed.id)).toEqual(observed);
  expect(f.repository.listAccounts()).toHaveLength(2);
  expect(f.repository.isWatchOnly(observed.id)).toBe(false);
  expect(refreshed).toHaveBeenCalledTimes(1);
  expect(completed).toHaveBeenCalledWith(observed.id);
  expect(importExistingWalletAccount).not.toHaveBeenCalled();
  expect(JSON.stringify(h.h.states)).not.toContain(SYNTHETIC_STELLAR_SECRET);
  h.close();
});

it.each(['initial', 'return'] as const)('requires fresh authorization after %s Android backup protection failure', async stage => {
  const platform = Object.getOwnPropertyDescriptor(Platform, 'OS')!;
  const original = NativeModules.ScreenCaptureProtection;
  const check = jest.fn(async () => true);
  if (stage === 'return') check.mockResolvedValueOnce(true);
  check.mockResolvedValueOnce(false);
  const stop = jest.fn();
  const f = fixture();
  f.persist();
  const onComplete = jest.fn();
  const h = screenHarness(() => PendingMnemonicBackupScreen({ dependencies: f.dependencies, signerId: signer.id, onComplete }));
  try {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    NativeModules.ScreenCaptureProtection = {
      startRecoveryCaptureProtection: jest.fn(async () => true),
      isRecoveryCaptureProtected: check,
      stopRecoveryCaptureProtection: stop,
    };
    h.press('Reveal recovery phrase');
    await h.authorize(passphrase);
    h.render();
    const v = h.verifier();
    await settle();
    v.render();
    if (stage === 'return') {
      v.press('backup.verify.start');
      v.render();
      v.press('backup.verify.showPhrase');
      await settle();
    }
    expect(stop).toHaveBeenCalledTimes(1);
    expect(nodes(h.render()).some(node => node.type === MnemonicBackupVerification)).toBe(false);
    v.close();
    expect(f.repository.getSigner(signer.id)?.backupState).toBe('pending');
    expect(onComplete).not.toHaveBeenCalled();
    h.press('Reveal recovery phrase');
    expect(f.reveal).toHaveBeenCalledTimes(1);
    await h.authorize(passphrase);
    h.render();
    const retry = h.verifier();
    await settle();
    retry.render();
    expect(f.reveal).toHaveBeenCalledTimes(2);
    expect(retry.outputs().map(field => field.read())).toEqual(mnemonic.split(' '));
    retry.close();
  } finally {
    h.close();
    Object.defineProperty(Platform, 'OS', platform);
    if (original === undefined) delete NativeModules.ScreenCaptureProtection;
    else NativeModules.ScreenCaptureProtection = original;
  }
});
