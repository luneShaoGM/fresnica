import { RecipientScanSheet, type ClassicAddressScanner } from '../contacts/RecipientScanSheet';
import { NativeButton } from '@ui/components/NativeButton';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { NewPassphraseGuidance } from '../security/NewPassphraseGuidance/NewPassphraseGuidance';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { assessNewProtectionPassphrase } from '@capabilities/application-security/newPassphrasePolicy';
import { requiresExistingAppPassphrase } from '@capabilities/application-security/verifyExistingAppPassphrase';
import { AccountProvisioningInProgressError, subscribeProtectedAccountProvisioning } from '@capabilities/account/provisionAccount';
import { Screen } from '@ui/components';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { SelectField } from '@ui/components/SelectField';
import { useAppTheme, useThemedStyles, type AppTheme } from '@ui/theme';

import { useLocalization } from '../../locale';
import { projectFeatureError } from '../featureError';
import { MnemonicBackupVerification, type MnemonicBackupVerificationHandle } from '../onboarding/MnemonicBackupVerification';
import { PendingMnemonicBackupScreen } from '../onboarding/PendingMnemonicBackupScreen';
import { SensitiveTextInput, type SensitiveTextInputHandle, type SensitiveTextInputProps } from '../onboarding/SensitiveTextInput';
import { useSensitiveFlowLifetime, type SensitiveFlowRequest } from '../onboarding/useSensitiveFlowLifetime';
import { completeMnemonicBackup, resolveOnboardingBootstrap } from '../onboarding/onboardingBootstrap';
import {
  runWatchOnlyOnboarding,
  type OnboardingProvisioningDependencies,
} from '../onboarding/runOnboardingProvisioning';
import { createExistingWalletAccount, type ExistingWalletCreateResult } from './createExistingWalletAccount';
import {
  deriveExistingWalletAccount,
  listExistingWalletHdSourceCandidates,
  stellarHdPath,
} from './deriveExistingWalletAccount';
import { importExistingWalletAccount } from './importExistingWalletAccount';

type AddMode = 'create' | 'derive-hd' | 'import-mnemonic' | 'import-secret' | 'watch-only';
type CreatedState = Readonly<{
  accountId: string;
  signerId: string;
  visible: boolean;
  systemAuthRegistration: ExistingWalletCreateResult['systemAuthRegistration'];
}>;

type Props = Readonly<{
  dependencies: OnboardingProvisioningDependencies;
  watchOnlyScanner?: ClassicAddressScanner;
  onCreatedAccountReady: (accountId: string) => void | Promise<void>;
  onAccountPersisted: () => void;
  onWatchOnlyComplete: () => void;
  onCancel: () => void;
}>;

export function AddAccountScreen({
  dependencies,
  watchOnlyScanner,
  onCreatedAccountReady,
  onAccountPersisted,
  onWatchOnlyComplete,
  onCancel,
}: Props) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  const [mode, setMode] = useState<AddMode>();
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [scanTicket, setScanTicket] = useState<symbol>();
  const scanOwner = useRef<symbol | undefined>(undefined);
  const secretInput = useRef<SensitiveTextInputHandle>(null);
  const mnemonicInput = useRef<SensitiveTextInputHandle>(null);
  const mnemonicPassphraseInput = useRef<SensitiveTextInputHandle>(null);
  const passphraseInput = useRef<SensitiveTextInputHandle>(null);
  const confirmationInput = useRef<SensitiveTextInputHandle>(null);
  const currentPassphraseInput = useRef<PassphraseInputHandle>(null);
  const promptEpoch = useRef(0);
  const promptEpochAtRender = promptEpoch.current;
  const currentPromptDependencies = useRef(dependencies);
  currentPromptDependencies.current = dependencies;
  const pendingAuthorization = useRef<
    | {
        dependencies: OnboardingProvisioningDependencies;
        sourceIsCurrent: () => boolean;
        submit: (passphrase: string) => Promise<void>;
      }
    | undefined
  >(undefined);
  const [currentPassphrasePresent, setCurrentPassphrasePresent] = useState(false);
  const { ticket, open, clear: clearAuthorization, owns: ownsAuthorization } = useReviewAuthorization(
    currentPassphraseInput,
    setCurrentPassphrasePresent,
  );
  const verifier = useRef<MnemonicBackupVerificationHandle>(null);
  const pendingPhrase = useRef<{ mnemonic: string; owner: SensitiveFlowRequest } | undefined>(undefined);
  const needsAccountRefresh = useRef(false);
  const [secretPresent, setSecretPresent] = useState(false);
  const [mnemonicPresent, setMnemonicPresent] = useState(false);
  const [mnemonicIndex, setMnemonicIndex] = useState('0');
  const [mnemonicLanguage, setMnemonicLanguage] = useState('');
  const [hdSourceSignerId, setHdSourceSignerId] = useState('');
  const [hdIndex, setHdIndex] = useState('1');
  const [created, setCreated] = useState<CreatedState>();
  const [error, setError] = useState<string>();
  const hdSourceCandidates = listExistingWalletHdSourceCandidates(dependencies);
  const requiresCurrentPassphrase = requiresExistingAppPassphrase(dependencies.repository);
  const [shortRiskAccepted, setShortRiskAccepted] = useState(false);
  const [passphraseAssessment, setPassphraseAssessment] = useState(() => assessNewProtectionPassphrase(''));
  const [confirmationMatches, setConfirmationMatches] = useState(false);
  const lifetime = useSensitiveFlowLifetime(clearOwnedMaterial, resumePersistedBackup, dependencies);
  const { busy, owns, resumeWhenIdle } = lifetime;
  useEffect(() => subscribeProtectedAccountProvisioning(dependencies.repository, resumeWhenIdle), [dependencies.repository, resumeWhenIdle]);
  const attachVerifier = useCallback((input: MnemonicBackupVerificationHandle | null) => {
    verifier.current = input;
    if (!input) return;
    const pending = pendingPhrase.current;
    pendingPhrase.current = undefined;
    if (pending && owns(pending.owner)) input.load(pending.mnemonic);
  }, [owns]);
  const newPassphraseReady =
    !passphraseAssessment.rejection &&
    (passphraseAssessment.meetsMinimum || shortRiskAccepted) &&
    confirmationMatches;

  function closePassphrasePrompt() {
    pendingAuthorization.current = undefined;
    clearAuthorization();
  }

  function invalidatePromptOnEdit() {
    if (pendingAuthorization.current) closePassphrasePrompt();
  }

  function closeAddressScan() {
    scanOwner.current = undefined;
    setScanTicket(undefined);
  }

  function clearOwnedMaterial(updateUi: boolean) {
    scanOwner.current = undefined;
    if (updateUi) setScanTicket(undefined);
    promptEpoch.current += 1;
    pendingAuthorization.current = undefined;
    if (updateUi) clearAuthorization();
    else currentPassphraseInput.current?.clear();
    for (const input of [secretInput, mnemonicInput, mnemonicPassphraseInput, passphraseInput, confirmationInput]) {
      input.current?.clear(false);
    }
    pendingPhrase.current = undefined;
    verifier.current?.clear(updateUi);
    if (updateUi) {
      setSecretPresent(false);
      setMnemonicPresent(false);
      setPassphraseAssessment(assessNewProtectionPassphrase(''));
      setConfirmationMatches(false);
      setShortRiskAccepted(false);
      setCreated(current => current ? { ...current, visible: false } : current);
      setError(undefined);
    }
  }

  function resumePersistedBackup(reason?: 'provisioning') {
    try {
      const bootstrap = resolveOnboardingBootstrap(dependencies);
      if (bootstrap.kind === 'pending-mnemonic-backup') {
        if (pendingAuthorization.current) closePassphrasePrompt();
        setError(undefined);
        setCreated(current => current?.signerId === bootstrap.signerId && current.accountId === bootstrap.accountId ? current : {
          accountId: bootstrap.accountId,
          signerId: bootstrap.signerId,
          systemAuthRegistration: 'not-configured',
          visible: false,
        });
      } else {
        setCreated(undefined);
        if (needsAccountRefresh.current || reason === 'provisioning') {
          needsAccountRefresh.current = false;
          // A retired import/derivation may have persisted. Refresh only the
          // public account list; do not navigate or change its default account.
          onAccountPersisted();
        }
      }
    } catch (caught) {
      setError(readableError(caught, t('accounts.add.error')));
    }
  }

  function consumeProtection(currentPassphrase?: string) {
    if (currentPassphrase !== undefined) return { appPassphrase: currentPassphrase };
    const riskAccepted = shortRiskAccepted;
    return {
      appPassphrase: passphraseInput.current?.consume() ?? '',
      confirmAppPassphrase: confirmationInput.current?.consume() ?? '',
      shortPassphraseRiskAccepted: riskAccepted,
    };
  }

  function finish(owner: NonNullable<ReturnType<typeof lifetime.begin>>, reconcileProvisioning = false) {
    const retired = !lifetime.isCurrent(owner);
    lifetime.finish(owner);
    if (retired || reconcileProvisioning) lifetime.resume(reconcileProvisioning ? 'provisioning' : undefined);
  }

  function resetImportMetadata() {
    setMnemonicIndex('0');
    setMnemonicLanguage('');
  }

  function resetHdMetadata() {
    setHdSourceSignerId('');
    setHdIndex('1');
  }

  function chooseMode(nextMode: AddMode) {
    lifetime.retire();
    resetImportMetadata();
    resetHdMetadata();
    setAddress('');
    setError(undefined);
    setMode(nextMode);
  }

  function backToChoices() {
    if (busy) return;
    lifetime.retire();
    resetImportMetadata();
    resetHdMetadata();
    setAddress('');
    setError(undefined);
    setMode(undefined);
  }

  async function submitCreate(currentPassphrase?: string) {
    const owner = lifetime.begin();
    if (!owner) return;
    const protection = consumeProtection(currentPassphrase);
    setError(undefined);
    try {
      const result = await createExistingWalletAccount(dependencies, {
        ...protection,
        label,
      });
      if (lifetime.isCurrent(owner)) {
        pendingPhrase.current = { mnemonic: result.backup.mnemonic, owner };
        setCreated({
          accountId: result.account.account.id,
          signerId: result.account.signer.id,
          systemAuthRegistration: result.systemAuthRegistration,
          visible: true,
        });
      }
    } catch (caught) {
      if (lifetime.isCurrent(owner)) setError(readableError(caught, t('accounts.add.error')));
    } finally {
      finish(owner, true);
    }
  }

  async function submitImport(currentPassphrase?: string) {
    if (mode !== 'import-mnemonic' && mode !== 'import-secret') return;
    const owner = lifetime.begin();
    if (!owner) return;
    const protection = consumeProtection(currentPassphrase);
    const secret = secretInput.current?.consume() ?? '';
    const mnemonic = mnemonicInput.current?.consume() ?? '';
    const mnemonicPassphrase = mnemonicPassphraseInput.current?.consume() ?? '';
    let reconcileProvisioning = false;
    setError(undefined);
    try {
      const result =
        mode === 'import-secret'
          ? await importExistingWalletAccount(dependencies, {
              kind: 'secret',
              secret,
              ...protection,
              label,
            })
          : await importExistingWalletAccount(dependencies, {
              kind: 'mnemonic',
              mnemonic,
              mnemonicPassphrase,
              index: parseDerivationIndex(mnemonicIndex),
              ...(mnemonicLanguage.trim() ? { language: mnemonicLanguage.trim() } : {}),
              ...protection,
              label,
            });
      if (lifetime.isCurrent(owner)) {
        onAccountPersisted();
        await onCreatedAccountReady(result.account.account.id);
      } else {
        needsAccountRefresh.current = true;
      }
    } catch (caught) {
      reconcileProvisioning = caught instanceof AccountProvisioningInProgressError;
      if (lifetime.isCurrent(owner)) setError(readableImportError(caught, t));
    } finally {
      finish(owner, reconcileProvisioning);
    }
  }

  async function submitHdDerive(appPassphrase: string) {
    if (mode !== 'derive-hd') return;
    const owner = lifetime.begin();
    if (!owner) return;
    let reconcileProvisioning = false;
    setError(undefined);
    try {
      const result = await deriveExistingWalletAccount(dependencies, {
        sourceSignerId: hdSourceSignerId,
        index: parseHdDerivationIndex(hdIndex),
        appPassphrase,
        label,
      });
      if (lifetime.isCurrent(owner)) {
        onAccountPersisted();
        await onCreatedAccountReady(result.account.account.id);
      } else {
        needsAccountRefresh.current = true;
      }
    } catch (caught) {
      reconcileProvisioning = caught instanceof AccountProvisioningInProgressError;
      if (lifetime.isCurrent(owner)) setError(readableHdError(caught, t));
    } finally {
      finish(owner, reconcileProvisioning);
    }
  }

  async function submitWatchOnly() {
    if (scanOwner.current) return;
    const owner = lifetime.begin();
    if (!owner) return;
    setError(undefined);
    try {
      await runWatchOnlyOnboarding(dependencies, { address, label });
      if (lifetime.isCurrent(owner)) onWatchOnlyComplete();
      else needsAccountRefresh.current = true;
    } catch (caught) {
      if (lifetime.isCurrent(owner)) setError(readableError(caught, t('accounts.add.error')));
    } finally {
      finish(owner);
    }
  }

  async function confirmCreatedBackup() {
    if (!created) return;
    const owner = lifetime.begin();
    if (!owner) return;
    pendingPhrase.current = undefined;
    verifier.current?.clear();
    setCreated(current => current ? { ...current, visible: false } : current);
    setError(undefined);
    try {
      await completeMnemonicBackup(dependencies, created.signerId, () =>
        onCreatedAccountReady(created.accountId),
      );
      if (lifetime.isCurrent(owner)) {
        verifier.current?.clear();
        setCreated(undefined);
      }
    } catch (caught) {
      if (lifetime.isCurrent(owner)) setError(readableError(caught, t('accounts.add.defaultError')));
    } finally {
      finish(owner);
    }
  }

  if (created && !created.visible) {
    return <PendingMnemonicBackupScreen dependencies={dependencies} signerId={created.signerId} disabled={busy}
      completionError={error} onComplete={() => onCreatedAccountReady(created.accountId)} />;
  }

  if (created) {
    return (
      <FlowShell title={t('accounts.add.backup.title')}>
        <View style={styles.backupHero}>
          <Text style={styles.heroTitle}>{t('accounts.add.backup.title')}</Text>
          <Text style={styles.description}>{t('accounts.add.backup.body')}</Text>
        </View>
        <MnemonicBackupVerification
          ref={attachVerifier}
          disabled={busy}
          onVerified={confirmCreatedBackup}
        />
        {created.systemAuthRegistration === 'repair-required' ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{t('accounts.add.systemAuthRepair')}</Text>
          </View>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </FlowShell>
    );
  }

  if (!mode) {
    return (
      <Screen scrollable={false} contentInset="none">
        <Header title={t('accounts.add.title')} onBack={() => { lifetime.retire(); onCancel(); }} disabled={busy} />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.intro}>{t('accounts.add.intro')}</Text>
          <ChoiceButton
            glyph="+"
            title={t('accounts.add.create.title')}
            subtitle={t('accounts.add.create.subtitle')}
            onPress={() => chooseMode('create')}
          />
          <ChoiceButton
            glyph="↘"
            title={t('accounts.add.importMnemonic.title')}
            subtitle={t('accounts.add.importMnemonic.subtitle')}
            onPress={() => chooseMode('import-mnemonic')}
          />
          <ChoiceButton
            glyph="K"
            title={t('accounts.add.importSecret.title')}
            subtitle={t('accounts.add.importSecret.subtitle')}
            onPress={() => chooseMode('import-secret')}
          />
          <ChoiceButton
            glyph="↳"
            title={t('accounts.add.deriveHd.title')}
            subtitle={
              hdSourceCandidates.length > 0
                ? t('accounts.add.deriveHd.subtitle')
                : t('accounts.add.deriveHd.unavailableSubtitle')
            }
            disabled={hdSourceCandidates.length === 0}
            onPress={() => chooseMode('derive-hd')}
          />
          <ChoiceButton
            glyph="◎"
            title={t('accounts.add.watchOnly.title')}
            subtitle={t('accounts.add.watchOnly.subtitle')}
            onPress={() => chooseMode('watch-only')}
          />
        </ScrollView>
      </Screen>
    );
  }

  if (mode === 'watch-only') {
    const ownsScanner = () => scanTicket !== undefined && scanOwner.current === scanTicket && lifetime.active();
    return (
      <FlowShell title={t('accounts.add.watchOnly.title')} onBack={backToChoices} backDisabled={busy || !!scanTicket}>
        <View style={styles.formContent}>
          <Text style={styles.description}>{t('accounts.add.watchOnly.subtitle')}</Text>
          <Field
            label={t('accounts.add.label')}
            value={label}
            onChangeText={setLabel}
            placeholder={t('accounts.add.labelPlaceholder')}
            editable={!busy && !scanTicket}
          />
          <Field
            label={t('accounts.add.watchOnly.address')}
            value={address}
            onChangeText={setAddress}
            placeholder={t('accounts.add.watchOnly.addressPlaceholder')}
            editable={!busy && !scanTicket}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          {watchOnlyScanner ? (
            <NativeButton
              label={t('accounts.add.watchOnly.scan')}
              variant="quiet"
              disabled={busy || !!scanTicket}
              onPress={() => {
                if (busy || scanOwner.current || !lifetime.active() || promptEpochAtRender !== promptEpoch.current) return;
                const next = Symbol();
                scanOwner.current = next;
                setScanTicket(next);
              }}
            />
          ) : null}
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
        </View>
        <View style={styles.footer}>
          <PrimaryButton
            disabled={busy || !!scanTicket || address.trim().length === 0}
            label={t('accounts.add.watchOnly.action')}
            busy={busy}
            onPress={submitWatchOnly}
          />
        </View>
        {watchOnlyScanner && scanTicket ? (
          <RecipientScanSheet
            scanner={watchOnlyScanner}
            active={ownsScanner()}
            onClose={() => {
              if (ownsScanner()) closeAddressScan();
            }}
            onSelect={({ address: scanned }) => {
              if (!ownsScanner()) return;
              closeAddressScan();
              setAddress(scanned);
              setError(undefined);
            }}
          />
        ) : null}
      </FlowShell>
    );
  }

  // An HD source is necessarily an existing protected signer: do not fall through to new-password creation.
  const protectionReady = requiresCurrentPassphrase || (mode !== 'derive-hd' && newPassphraseReady);
  const isMnemonicImport = mode === 'import-mnemonic';
  const isSecretImport = mode === 'import-secret';
  const isHdDerive = mode === 'derive-hd';
  const hdPath = isHdDerive ? readHdPath(hdIndex) : undefined;
  const flowTitle = isMnemonicImport
    ? t('accounts.add.importMnemonic.title')
    : isSecretImport
      ? t('accounts.add.importSecret.title')
      : isHdDerive
        ? t('accounts.add.deriveHd.title')
        : t('accounts.add.create.title');
  const flowIntro = isMnemonicImport
    ? t('accounts.add.importMnemonic.intro')
    : isSecretImport
      ? t('accounts.add.importSecret.intro')
      : isHdDerive
        ? t('accounts.add.deriveHd.intro')
        : requiresCurrentPassphrase
          ? t('accounts.add.create.existingPassphraseIntro')
          : t('accounts.add.create.newPassphraseIntro');

  const locked = busy || ticket !== undefined;
  const actionLabel = t(
    isMnemonicImport
      ? 'accounts.add.importMnemonic.action'
      : isSecretImport
        ? 'accounts.add.importSecret.action'
        : isHdDerive
          ? 'accounts.add.deriveHd.action'
          : 'accounts.add.create.action',
  );

  function beginProtectedAction() {
    if (
      busy ||
      promptEpochAtRender !== promptEpoch.current ||
      currentPromptDependencies.current !== dependencies ||
      pendingAuthorization.current ||
      !lifetime.active() ||
      !protectionReady ||
      (isSecretImport && !secretPresent) ||
      (isMnemonicImport && !mnemonicPresent)
    ) return;
    const submit = isMnemonicImport || isSecretImport ? submitImport : submitCreate;
    // Do not use a stale render to select between the preexisting and first-wallet protections.
    if (requiresExistingAppPassphrase(dependencies.repository) !== requiresCurrentPassphrase) return;
    if (!requiresCurrentPassphrase) return isHdDerive ? undefined : submit();
    const record = isHdDerive ? dependencies.repository.getSigner(hdSourceSignerId) : undefined;
    const source = record && { id: record.id, publicKey: record.publicKey, envelopeJson: record.envelopeJson };
    if (isHdDerive && (!hdPath || !source?.envelopeJson ||
      !hdSourceCandidates.some(candidate => candidate.signerId === source.id))) return;
    pendingAuthorization.current = {
      dependencies,
      sourceIsCurrent: () => {
        if (!source) return true;
        const current = dependencies.repository.getSigner(source.id);
        return (
          current?.publicKey === source.publicKey &&
          current.envelopeJson === source.envelopeJson &&
          listExistingWalletHdSourceCandidates(dependencies).some(candidate => candidate.signerId === source.id)
        );
      },
      submit: isHdDerive ? submitHdDerive : submit,
    };
    setError(undefined);
    open();
  }

  function confirmProtectedAction() {
    if (!ownsAuthorization(ticket) || !lifetime.active() || busy ||
        currentPromptDependencies.current !== dependencies) return;
    const action = pendingAuthorization.current;
    if (action?.dependencies !== dependencies || !requiresExistingAppPassphrase(dependencies.repository)) {
      closePassphrasePrompt();
      return;
    }
    if (!action.sourceIsCurrent()) {
      closePassphrasePrompt();
      setError(t('accounts.add.deriveHd.error'));
      return;
    }
    const passphrase = currentPassphraseInput.current?.consume();
    if (!passphrase) return;
    closePassphrasePrompt();
    return action.submit(passphrase);
  }

  return (
    <FlowShell title={flowTitle} onBack={backToChoices} backDisabled={locked}>
      <View style={styles.formContent}>
        <Text style={styles.description}>{flowIntro}</Text>
        <Field
          label={t('accounts.add.label')}
          value={label}
          onChangeText={value => { invalidatePromptOnEdit(); setLabel(value); }}
          placeholder={t('accounts.add.labelPlaceholder')}
          editable={!locked}
        />
        {isSecretImport ? (
          <SensitiveField
            label={t('accounts.add.import.secret')}
            inputRef={secretInput}
            onTextChange={value => { invalidatePromptOnEdit(); setSecretPresent(value.trim().length > 0); }}
            placeholder={t('accounts.add.import.secretPlaceholder')}
            editable={!locked}
            secureTextEntry
            autoCapitalize="characters"
            autoCorrect={false}
          />
        ) : null}
        {isHdDerive ? (
          <>
            <SelectField
              label={t('accounts.add.deriveHd.source')}
              placeholder={t('accounts.add.deriveHd.chooseSource')}
              value={hdSourceSignerId}
              options={hdSourceCandidates.map(candidate => ({
                value: candidate.signerId,
                label: candidate.accountLabel,
                description: candidate.signerPublicKey,
                accessibilityLabel: `${candidate.accountLabel}: ${candidate.signerPublicKey}`,
              }))}
              disabled={locked}
              onValueChange={value => { invalidatePromptOnEdit(); setHdSourceSignerId(value); }}
            />
            <Field
              label={t('accounts.add.deriveHd.index')}
              value={hdIndex}
              onChangeText={value => { invalidatePromptOnEdit(); setHdIndex(value); }}
              placeholder="1"
              editable={!locked}
              keyboardType="number-pad"
            />
            <View style={styles.pathBox}>
              <Text style={styles.pathLabel}>{t('accounts.add.deriveHd.path')}</Text>
              <Text accessibilityLabel={t('accounts.add.deriveHd.path')} selectable style={styles.pathValue}>
                {hdPath ?? t('accounts.add.deriveHd.invalidPath')}
              </Text>
            </View>
          </>
        ) : null}
        {isMnemonicImport ? (
          <>
            <SensitiveField
              label={t('accounts.add.import.mnemonic')}
              inputRef={mnemonicInput}
              onTextChange={value => { invalidatePromptOnEdit(); setMnemonicPresent(value.trim().length > 0); }}
              placeholder={t('accounts.add.import.mnemonicPlaceholder')}
              editable={!locked}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
            />
            <SensitiveField
              label={t('accounts.add.import.mnemonicPassphrase')}
              inputRef={mnemonicPassphraseInput}
              onTextChange={invalidatePromptOnEdit}
              placeholder={t('accounts.add.import.mnemonicPassphrasePlaceholder')}
              editable={!locked}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Field
              label={t('accounts.add.import.mnemonicIndex')}
              value={mnemonicIndex}
              onChangeText={value => { invalidatePromptOnEdit(); setMnemonicIndex(value); }}
              placeholder="0"
              editable={!locked}
              keyboardType="number-pad"
            />
            <Field
              label={t('accounts.add.import.mnemonicLanguage')}
              value={mnemonicLanguage}
              onChangeText={value => { invalidatePromptOnEdit(); setMnemonicLanguage(value); }}
              placeholder={t('accounts.add.import.mnemonicLanguagePlaceholder')}
              editable={!locked}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </>
        ) : null}
        {!requiresCurrentPassphrase && !isHdDerive ? (
          <>
            <SensitiveField
              label={t('accounts.add.newPassphrase')}
              inputRef={passphraseInput}
              onTextChange={value => {
                setPassphraseAssessment(assessNewProtectionPassphrase(value));
                setConfirmationMatches(!!value && value === confirmationInput.current?.read());
                setShortRiskAccepted(false);
              }}
              placeholder={t('accounts.add.newPassphrasePlaceholder')}
              editable={!locked}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <SensitiveField
              label={t('accounts.add.confirmPassphrase')}
              inputRef={confirmationInput}
              onTextChange={value => setConfirmationMatches(!!value && value === passphraseInput.current?.read())}
              placeholder={t('accounts.add.confirmPassphrasePlaceholder')}
              editable={!locked}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <NewPassphraseGuidance
              assessment={passphraseAssessment}
              accepted={shortRiskAccepted}
              disabled={locked}
              onAccept={setShortRiskAccepted}
            />
          </>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </View>
      <View style={styles.footer}>
        <PrimaryButton
          disabled={
            locked ||
            !protectionReady ||
            (isSecretImport && !secretPresent) ||
            (isMnemonicImport && !mnemonicPresent) ||
            (isHdDerive && (hdSourceSignerId.length === 0 || hdPath === undefined))
          }
          label={actionLabel}
          busy={busy}
          onPress={beginProtectedAction}
        />
      </View>
      <PassphrasePrompt
        visible={ticket !== undefined}
        title={actionLabel}
        label={t('accounts.add.currentPassphrase')}
        hint={t('accounts.add.currentPassphrasePlaceholder')}
        confirmLabel={t('passphrase.prompt.confirm')}
        cancelLabel={t('common.cancel')}
        inputRef={currentPassphraseInput}
        busy={busy}
        hasValue={currentPassphrasePresent}
        onPresenceChange={setCurrentPassphrasePresent}
        onConfirm={confirmProtectedAction}
        onCancel={closePassphrasePrompt}
        onExpire={closePassphrasePrompt}
      />
    </FlowShell>
  );
}

function Header({ title, onBack, disabled = false }: Readonly<{ title: string; onBack: () => void; disabled?: boolean }>) {
  const { t } = useLocalization();
  return <CenteredPageHeader title={title} backLabel={t('common.back')} onBack={onBack} backDisabled={disabled} />;
}

function FlowShell({
  title,
  onBack,
  backDisabled = false,
  children,
}: React.PropsWithChildren<
  Readonly<{
    title: string;
    onBack?: () => void;
    backDisabled?: boolean;
  }>
>) {
  const styles = useThemedStyles(createStyles);
  return (
    <Screen scrollable={false} contentInset="none">
      {onBack ? (
        <Header title={title} onBack={onBack} disabled={backDisabled} />
      ) : (
        <CenteredPageHeader title={title} backLabel="" />
      )}
      <ScrollView
        contentContainerStyle={styles.flowScroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </Screen>
  );
}

function ChoiceButton({
  glyph,
  title,
  subtitle,
  disabled = false,
  onPress,
}: Readonly<{
  glyph: string;
  title: string;
  subtitle: string;
  disabled?: boolean;
  onPress: () => void;
}>) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={title}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choiceButton,
        disabled ? styles.disabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <View style={styles.choiceGlyphBox}>
        <Text allowFontScaling={false} style={styles.choiceGlyph}>
          {glyph}
        </Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceSubtitle}>{subtitle}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { label, ...inputProps } = props;
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...inputProps}
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        placeholderTextColor={theme.colors.textTertiary}
        selectionColor={theme.colors.actionPrimary}
        style={styles.input}
      />
    </View>
  );
}

function SensitiveField({ label, inputRef, ...props }: SensitiveTextInputProps & {
  label: string;
  inputRef: React.RefObject<SensitiveTextInputHandle | null>;
}) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <SensitiveTextInput
        {...props}
        ref={inputRef}
        accessibilityLabel={props.accessibilityLabel ?? label}
        placeholderTextColor={theme.colors.textTertiary}
        selectionColor={theme.colors.actionPrimary}
        style={styles.input}
      />
    </View>
  );
}

function PrimaryButton({
  disabled,
  label,
  busy,
  onPress,
}: Readonly<{
  disabled: boolean;
  label: string;
  busy: boolean;
  onPress: () => void;
}>) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        disabled ? styles.disabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={theme.colors.onActionPrimary} />
      ) : (
        <Text style={styles.primaryButtonText}>{label}</Text>
      )}
    </Pressable>
  );
}

function readableError(error: unknown, fallbackMessage: string): string {
  return projectFeatureError(error, { fallbackMessage }).message;
}

function readableHdError(error: unknown, t: ReturnType<typeof useLocalization>['t']): string {
  return projectFeatureError(error, {
    fallbackMessage: t('accounts.add.deriveHd.error'),
    messages: {
      'invalid-passcode': t('accounts.add.deriveHd.invalidPassphrase'),
      'invalid-passphrase': t('accounts.add.deriveHd.invalidPassphrase'),
      'protected-signer-envelope-missing': t('accounts.add.deriveHd.sourceUnavailable'),
      'hd-source-not-eligible': t('accounts.add.deriveHd.sourceUnavailable'),
      'account-already-exists': t('accounts.add.deriveHd.accountExists'),
      'account-not-selectable': t('accounts.add.deriveHd.accountHidden'),
      'invalid-derivation-index': t('accounts.add.deriveHd.invalidIndex'),
      'invalid-input': t('accounts.add.deriveHd.sourceUnavailable'),
      'default-account-persistence-failed': t('accounts.add.defaultError'),
    },
  }).message;
}

function readableImportError(error: unknown, t: ReturnType<typeof useLocalization>['t']): string {
  return projectFeatureError(error, {
    fallbackMessage: t('accounts.add.import.error'),
    messages: {
      'invalid-passcode': t('accounts.add.import.invalidPassphrase'),
      'invalid-passphrase': t('accounts.add.import.invalidPassphrase'),
      'app-passphrase-too-short': t('accounts.add.import.passphraseTooShort'),
      'app-passphrase-confirmation-mismatch': t('accounts.add.import.passphraseMismatch'),
      'protected-signer-envelope-missing': t('accounts.add.import.protectedSignerMissing'),
      'account-already-exists': t('accounts.add.import.accountExists'),
      'account-not-selectable': t('accounts.add.import.accountHidden'),
      'invalid-derivation-index': t('accounts.add.import.invalidIndex'),
      'invalid-input': t('accounts.add.import.invalidMaterial'),
      'default-account-persistence-failed': t('accounts.add.defaultError'),
    },
  }).message;
}

function parseDerivationIndex(value: string): number {
  const normalized = value.trim();
  if (!/^\d+$/u.test(normalized)) {
    throw new Error('invalid-derivation-index');
  }
  const index = Number(normalized);
  if (!Number.isSafeInteger(index) || index < 0) {
    throw new Error('invalid-derivation-index');
  }
  return index;
}

function parseHdDerivationIndex(value: string): number {
  const index = parseDerivationIndex(value);
  stellarHdPath(index);
  return index;
}

function readHdPath(value: string): string | undefined {
  try {
    return stellarHdPath(parseDerivationIndex(value));
  } catch {
    return undefined;
  }
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    flex: { flex: 1 },
    header: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
    },
    backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
    backGlyph: { fontSize: 36, lineHeight: 38, fontWeight: '300', color: theme.colors.surfaceStrong },
    headerTitle: {
      flex: 1,
      textAlign: 'center',
      paddingVertical: theme.spacing.sm,
      fontSize: 18,
      lineHeight: 22,
      fontWeight: '800',
      color: theme.colors.textPrimary,
    },
    headerSpacer: { width: 42 },
    content: { paddingHorizontal: 18, paddingTop: 28, paddingBottom: 32, gap: 12 },
    intro: { color: theme.colors.textSecondary, fontSize: 14, lineHeight: 21, marginBottom: 8 },
    choiceButton: {
      minHeight: 78,
      borderRadius: 12,
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: 14,
      paddingVertical: theme.spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    choiceGlyphBox: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceStrong,
    },
    choiceGlyph: { color: theme.colors.onSurfaceStrong, fontSize: 22, fontWeight: '800' },
    choiceTitle: { color: theme.colors.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: '800' },
    choiceSubtitle: { color: theme.colors.textSecondary, fontSize: 11, lineHeight: 16, marginTop: 3 },
    chevron: { color: theme.colors.textTertiary, fontSize: 28, fontWeight: '300' },
    flowScroll: { flexGrow: 1, paddingBottom: 18 },
    formContent: { paddingHorizontal: 18, paddingTop: 22, gap: 14 },
    description: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 20 },
    field: { gap: 7 },
    fieldLabel: { color: theme.colors.textPrimary, fontSize: 12, lineHeight: 16, fontWeight: '700' },
    pathBox: { borderRadius: 10, backgroundColor: theme.colors.surfaceMuted, padding: 12, gap: 4 },
    pathLabel: { color: theme.colors.textSecondary, fontSize: 11, lineHeight: 15, fontWeight: '700' },
    pathValue: { color: theme.colors.textPrimary, fontSize: 14, lineHeight: 19, fontWeight: '700' },
    input: {
      minHeight: 50,
      borderRadius: 10,
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: 13,
      color: theme.colors.textPrimary,
      fontSize: 14,
    },
    error: {
      marginHorizontal: 18,
      marginTop: 14,
      borderRadius: 9,
      padding: 12,
      backgroundColor: theme.colors.negativeMuted,
      color: theme.colors.negative,
      fontSize: 12,
      lineHeight: 18,
    },
    notice: {
      marginHorizontal: 18,
      marginTop: 14,
      borderRadius: 9,
      padding: 12,
      backgroundColor: theme.colors.surfaceMuted,
    },
    noticeText: { color: theme.colors.textSecondary, fontSize: 12, lineHeight: 18 },
    footer: {
      marginTop: 'auto',
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 10,
    },
    primaryButton: {
      minHeight: 52,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimary,
    },
    primaryButtonText: {
      textAlign: 'center',
      color: theme.colors.onActionPrimary,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '800',
    },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.68 },
    backupHero: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 28, gap: 8 },
    heroTitle: {
      color: theme.colors.textPrimary,
      fontSize: 22,
      lineHeight: 28,
      fontWeight: '800',
      textAlign: 'center',
    },
  });
}
