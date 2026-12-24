import type { NewMnemonicOption } from '@capabilities/account/newMnemonicLength';
import { DraftMnemonicBackup } from '../onboarding/DraftMnemonicBackup';
import { useMnemonicDraftChoices } from '../onboarding/useMnemonicDraftChoices';
import { RecipientScanSheet, type ClassicAddressScanner } from '../contacts/RecipientScanSheet';
import { LocalQrScanSheet } from '../contacts/LocalQrScanSheet';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { NewPassphraseGuidance } from '../security/NewPassphraseGuidance/NewPassphraseGuidance';
import { AppIcon, type AppIconName } from '@ui/components/AppIcon';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  checkMnemonicWordFormat,
  checkStellarSecretFormat,
  isSupportedMnemonicImportLanguage,
  parseAccountImportIndex,
  readAccountImportQr,
  type ImportFormatStatus,
} from '@capabilities/account/accountImportFormat';
import { assessNewProtectionPassphrase } from '@capabilities/application-security/newPassphrasePolicy';
import { requiresExistingAppPassphrase } from '@capabilities/application-security/verifyExistingAppPassphrase';
import {
  AccountProvisioningInProgressError,
  canUpgradeWatchOnlyAccount,
  commitGeneratedMnemonicDraft,
  prepareGeneratedMnemonicDrafts,
  subscribeProtectedAccountProvisioning,
  upgradeWatchOnlyAccount,
  type WatchOnlyUpgradeTarget,
} from '@capabilities/account/provisionAccount';
import { Button, Card, Screen } from '@ui/components';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { SelectField } from '@ui/components/SelectField';
import { useAppTheme, useThemedStyles, type AppTheme } from '@ui/theme';

import { useLocalization } from '../../locale';
import { isIncorrectPassphrase, projectFeatureError } from '../featureError';
import { PendingMnemonicBackupScreen } from '../onboarding/PendingMnemonicBackupScreen';
import { SensitiveTextInput, type SensitiveTextInputHandle, type SensitiveTextInputProps } from '../onboarding/SensitiveTextInput';
import { useSensitiveFlowLifetime } from '../onboarding/useSensitiveFlowLifetime';
import { canDeferMnemonicDraft, findPendingMnemonicDraft } from '@capabilities/account/pendingMnemonicDraft';
import {
  runWatchOnlyOnboarding,
  type OnboardingProvisioningDependencies,
} from '../onboarding/runOnboardingProvisioning';
import {
  deriveExistingWalletAccount,
  listExistingWalletHdSourceCandidates,
  stellarHdPath,
} from './deriveExistingWalletAccount';
import { importExistingWalletAccount, type ExistingWalletImportInput } from './importExistingWalletAccount';

type AddMode = 'create' | 'derive-hd' | 'import-mnemonic' | 'import-secret' | 'watch-only';
type ImportQrMode = Extract<AddMode, 'import-secret' | 'import-mnemonic'>;
type CreatedState = Readonly<{
  accountId: string;
  signerId: string;
  selectionPending?: true;
}>;

type Props = Readonly<{
  dependencies: OnboardingProvisioningDependencies;
  scanner?: ClassicAddressScanner;
  initialWatchOnly?: boolean;
  initialImportMode?: ImportQrMode;
  importCameraIngress?: Readonly<Partial<Record<ImportQrMode, ClassicAddressScanner['ingress']>>>;
  watchOnlyUpgradeTarget?: WatchOnlyUpgradeTarget;
  onCreatedAccountReady: (accountId: string) => void | Promise<void>;
  onAccountPersisted: () => void;
  onWatchOnlyComplete: () => void;
  onCancel: () => void;
}>;

export function AddAccountScreen({
  dependencies,
  scanner: originalScanner,
  initialWatchOnly = false,
  initialImportMode,
  importCameraIngress,
  watchOnlyUpgradeTarget,
  onCreatedAccountReady,
  onAccountPersisted,
  onWatchOnlyComplete,
  onCancel,
}: Props) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  const [mode, setMode] = useState<AddMode | undefined>(
    watchOnlyUpgradeTarget ? undefined : initialImportMode ?? (initialWatchOnly ? 'watch-only' : undefined),
  );
  const scopedImportIngress = !watchOnlyUpgradeTarget && (mode === 'import-secret' || mode === 'import-mnemonic')
    ? importCameraIngress?.[mode] : undefined;
  const scanner = useMemo(() => originalScanner && scopedImportIngress
    ? { ...originalScanner, ingress: scopedImportIngress } : originalScanner, [originalScanner, scopedImportIngress]);
  const [label, setLabel] = useState('');
  const [generationOpen, setGenerationOpen] = useState(false);
  const [generatingMnemonic, setGeneratingMnemonic] = useState(false);
  const choices = useMnemonicDraftChoices();
  const [address, setAddress] = useState('');
  const [scanTicket, setScanTicket] = useState<symbol>();
  const scanOwner = useRef<symbol | undefined>(undefined);
  const returningFromGrant = useRef(false);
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
  const needsAccountRefresh = useRef(false);
  const [secretFormat, setSecretFormat] = useState<ImportFormatStatus>('empty');
  const [mnemonicFormat, setMnemonicFormat] = useState<ImportFormatStatus>('empty');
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
  const lifetime = useSensitiveFlowLifetime(
    clearOwnedMaterial, resumePersistedBackup, dependencies,
    watchOnlyUpgradeTarget && JSON.stringify([watchOnlyUpgradeTarget.id, watchOnlyUpgradeTarget.networkId, watchOnlyUpgradeTarget.address]),
  );
  const { busy, retire, resumeWhenIdle, active: isFlowActive } = lifetime;
  useEffect(() => subscribeProtectedAccountProvisioning(dependencies.repository, resumeWhenIdle), [dependencies.repository, resumeWhenIdle]);
  const newPassphraseReady =
    !passphraseAssessment.rejection &&
    (passphraseAssessment.meetsMinimum || shortRiskAccepted) &&
    confirmationMatches;

  const backToCreateLabel = useCallback(() => {
    if (busy || ticket !== undefined) return;
    retire();
    setGenerationOpen(false);
  }, [busy, retire, ticket]);
  useEffect(() => {
    if (mode !== 'create' || !generationOpen || created) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isFlowActive()) return false;
      backToCreateLabel();
      return true;
    });
    return () => subscription.remove();
  }, [backToCreateLabel, created, generationOpen, isFlowActive, mode]);

  function closePassphrasePrompt() {
    pendingAuthorization.current = undefined;
    clearAuthorization();
  }

  function invalidatePromptOnEdit() {
    if (pendingAuthorization.current) closePassphrasePrompt();
  }

  function openScanner(fromGrant = false) {
    if (!scanner || busy || scanOwner.current || !lifetime.active() ||
        pendingAuthorization.current || promptEpochAtRender !== promptEpoch.current ||
        currentPromptDependencies.current !== dependencies) return;
    const next = Symbol();
    returningFromGrant.current = fromGrant;
    scanOwner.current = next;
    if (mode === 'import-mnemonic' || mode === 'import-secret') Keyboard.dismiss();
    setScanTicket(next);
  }

  // Only a newly restored, empty form may claim the confirmed Android prompt.
  useEffect(() => {
    if (watchOnlyUpgradeTarget || created || busy || !lifetime.active() || !scanner ||
        !((initialImportMode && mode === initialImportMode) || (initialWatchOnly && mode === 'watch-only'))) return;
    if (scanner.ingress.claimGrantedScan?.()) openScanner(true);
  });

  function ownsScanner() {
    return scanTicket !== undefined && scanOwner.current === scanTicket &&
      lifetime.active() && currentPromptDependencies.current === dependencies;
  }

  function closeScanner() {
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
    choices.clear(updateUi);
    if (updateUi) {
      setGeneratingMnemonic(false);
      setSecretFormat('empty');
      setMnemonicFormat('empty');
      setPassphraseAssessment(assessNewProtectionPassphrase(''));
      setConfirmationMatches(false);
      setShortRiskAccepted(false);
      setError(undefined);
    }
  }

  function resumePersistedBackup(reason?: 'provisioning') {
    if (watchOnlyUpgradeTarget) {
      if (needsAccountRefresh.current || reason === 'provisioning') {
        needsAccountRefresh.current = false;
        onAccountPersisted();
      }
      return;
    }
    try {
      const draft = findPendingMnemonicDraft(dependencies.repository);
      const canContinueWallet = !draft || canDeferMnemonicDraft(dependencies.repository, draft);
      if (draft && !canContinueWallet) {
        if (pendingAuthorization.current) closePassphrasePrompt();
        setError(undefined);
        setCreated(draft);
      } else {
        setCreated(current => {
          if (!current?.selectionPending) return undefined;
          const stored = dependencies.repository.getSigner(current.signerId);
          return stored?.backupState === 'deferred' || stored?.backupState === 'confirmed' ? current : undefined;
        });
      }
      if (canContinueWallet && (needsAccountRefresh.current || (!draft && reason === 'provisioning'))) {
        needsAccountRefresh.current = false;
        // A route that lost focus may have persisted a public record. Refresh
        // management or selection inventory, never select the persisted draft.
        onAccountPersisted();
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
    if (watchOnlyUpgradeTarget && nextMode !== 'import-mnemonic' && nextMode !== 'import-secret') return;
    lifetime.retire();
    resetImportMetadata();
    resetHdMetadata();
    setAddress('');
    setError(undefined);
    setGenerationOpen(false);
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
    let reconcileProvisioning = false;
    setError(undefined);
    if (currentPassphrase === undefined) setGeneratingMnemonic(true);
    try {
      const prepared = await prepareGeneratedMnemonicDrafts(dependencies, {
        ...protection, networkId: dependencies.networkId, label,
      }, () => {
        if (!lifetime.isCurrent(owner)) throw new Error('user-cancel');
      }, () => {
        closePassphrasePrompt();
        setGenerationOpen(true);
        setGeneratingMnemonic(true);
      });
      if (lifetime.isCurrent(owner)) choices.load(prepared);
    } catch (caught) {
      reconcileProvisioning = caught instanceof AccountProvisioningInProgressError;
      if (lifetime.isCurrent(owner)) {
        if (currentPassphrase !== undefined && isIncorrectPassphrase(caught)) {
          setError(t('passphrase.prompt.incorrect'));
        } else {
          closePassphrasePrompt();
          setError(readableError(caught, t('accounts.add.error')));
        }
      }
    } finally {
      if (lifetime.isCurrent(owner)) setGeneratingMnemonic(false);
      finish(owner, reconcileProvisioning);
    }
  }

  function currentImportFormatIsValid() {
    if (mode === 'import-secret') {
      return checkStellarSecretFormat(secretInput.current?.read() ?? '', dependencies.validateStellarSecretChecksum) === 'valid';
    }
    if (mode === 'import-mnemonic') {
      return checkMnemonicWordFormat(mnemonicInput.current?.read() ?? '') === 'valid' &&
        parseAccountImportIndex(mnemonicIndex) !== undefined && isSupportedMnemonicImportLanguage(mnemonicLanguage);
    }
    return true;
  }

  async function submitImport(currentPassphrase?: string) {
    if ((mode !== 'import-mnemonic' && mode !== 'import-secret') || !currentImportFormatIsValid()) return;
    const owner = lifetime.begin();
    if (!owner) return;
    const protection = consumeProtection(currentPassphrase);
    const secret = secretInput.current?.consume() ?? '';
    const mnemonic = mnemonicInput.current?.consume() ?? '';
    const mnemonicPassphrase = mnemonicPassphraseInput.current?.consume() ?? '';
    let reconcileProvisioning = false;
    setError(undefined);
    try {
      const input: ExistingWalletImportInput = mode === 'import-secret'
        ? { kind: 'secret', secret, ...protection, label }
        : {
            kind: 'mnemonic', mnemonic, mnemonicPassphrase,
            index: parseDerivationIndex(mnemonicIndex),
            ...(mnemonicLanguage.trim() ? { language: mnemonicLanguage.trim() } : {}),
            ...protection, label,
          };
      const account = watchOnlyUpgradeTarget
        ? await upgradeWatchOnlyAccount(dependencies, watchOnlyUpgradeTarget, input, () => {
            if (!lifetime.isCurrent(owner) || dependencies.networkId !== watchOnlyUpgradeTarget.networkId) {
              throw new Error('watch-only-upgrade-unavailable');
            }
          })
        : (await importExistingWalletAccount(dependencies, input)).account;
      if (lifetime.isCurrent(owner)) {
        onAccountPersisted();
        await onCreatedAccountReady(account.account.id);
      } else {
        needsAccountRefresh.current = true;
      }
    } catch (caught) {
      reconcileProvisioning = caught instanceof AccountProvisioningInProgressError;
      if (lifetime.isCurrent(owner)) setError(readableImportError(caught, t, mode));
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
        closePassphrasePrompt();
        onAccountPersisted();
        await onCreatedAccountReady(result.account.account.id);
      } else {
        needsAccountRefresh.current = true;
      }
    } catch (caught) {
      reconcileProvisioning = caught instanceof AccountProvisioningInProgressError;
      if (lifetime.isCurrent(owner)) {
        if (!isIncorrectPassphrase(caught)) closePassphrasePrompt();
        setError(readableHdError(caught, t));
      }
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

  async function saveNewBackup(option: NewMnemonicOption, later: boolean): Promise<boolean> {
    const draft = choices.read(option);
    if (!draft) return false;
    const owner = lifetime.begin();
    if (!owner) return false;
    setError(undefined);
    let saved: Awaited<ReturnType<typeof commitGeneratedMnemonicDraft>> | undefined;
    try {
      saved = await commitGeneratedMnemonicDraft(dependencies, draft, dependencies.networkId, () => {
        if (!lifetime.isCurrent(owner) || choices.read(option) !== draft) throw new Error('user-cancel');
      }, later ? 'deferred' : 'confirmed');
      if (!lifetime.isCurrent(owner)) {
        needsAccountRefresh.current = true;
        return true;
      }
      choices.clear(true);
      await onCreatedAccountReady(saved.account.id);
      return true;
    } catch (caught) {
      if (lifetime.isCurrent(owner)) {
        if (saved) setCreated({ accountId: saved.account.id, signerId: saved.signer.id, selectionPending: true });
        setError(readableError(caught, t(saved ? 'accounts.add.defaultError' : 'accounts.add.error')));
      }
      return saved !== undefined;
    } finally {
      finish(owner);
    }
  }

  function leaveBackup() {
    lifetime.retire();
    setCreated(undefined);
    onAccountPersisted();
    onCancel();
  }

  async function retryCreatedSelection(accountId: string) {
    const owner = lifetime.begin();
    if (!owner) return;
    try {
      await onCreatedAccountReady(accountId);
    } catch {
      if (lifetime.isCurrent(owner)) setError(t('accounts.add.defaultError'));
    } finally {
      finish(owner);
    }
  }

  if (created?.selectionPending) {
    return (
      <FlowShell title={t('accounts.add.title')} onBack={leaveBackup} backDisabled={busy}>
        <View style={styles.formContent}>
          <Text accessibilityRole="alert" style={styles.error}>{error ?? t('accounts.add.defaultError')}</Text>
          <NativeButton label={t('common.retry')} onPress={() => retryCreatedSelection(created.accountId)}
            disabled={busy} loading={busy} />
        </View>
      </FlowShell>
    );
  }

  if (created) {
    const pending = findPendingMnemonicDraft(dependencies.repository);
    const owningDraft = pending?.accountId === created.accountId && pending.signerId === created.signerId
      ? pending : undefined;
    const canLeave = !!owningDraft && canDeferMnemonicDraft(dependencies.repository, owningDraft);
    return <PendingMnemonicBackupScreen appearance="account" dependencies={dependencies} signerId={created.signerId} disabled={busy}
      onBack={canLeave ? leaveBackup : undefined}
      completionError={error} onComplete={() => onCreatedAccountReady(created.accountId)} />;
  }

  if (choices.ready || generatingMnemonic) {
    return (
      <DraftMnemonicBackup
        appearance="account"
        loading={!choices.ready}
        disabled={busy}
        onBack={backToCreateLabel}
        footer={error ? <Text accessibilityRole="alert" style={[styles.error, styles.backupError]}>{error}</Text> : null}
        readPhrase={choices.readPhrase}
        onRefresh={(option, credential) => choices.refresh(dependencies, lifetime, option, credential)}
        onSave={saveNewBackup}
      />
    );
  }

  const upgradeAvailable = !watchOnlyUpgradeTarget ||
    (dependencies.networkId === watchOnlyUpgradeTarget.networkId &&
      canUpgradeWatchOnlyAccount(dependencies.repository, watchOnlyUpgradeTarget));
  const upgradeTargetSummary = watchOnlyUpgradeTarget ? (
    <View style={styles.pathBox}>
      <Text style={styles.pathLabel}>{t('accounts.upgrade.address')}</Text>
      <Text style={styles.pathValue} selectable>{watchOnlyUpgradeTarget.address}</Text>
    </View>
  ) : null;

  if (!upgradeAvailable && !busy) {
    return (
      <FlowShell title={t('accounts.upgrade.title')} onBack={() => { lifetime.retire(); onCancel(); }}>
        <View style={styles.formContent}>
          <Text accessibilityRole="alert" style={styles.error}>{t('accounts.upgrade.unavailable')}</Text>
        </View>
      </FlowShell>
    );
  }

  if (!mode) {
    return (
      <FlowShell title={t(watchOnlyUpgradeTarget ? 'accounts.upgrade.title' : 'accounts.add.title')} onBack={() => { lifetime.retire(); onCancel(); }} backDisabled={busy}>
        <View style={styles.formContent}>
          {upgradeTargetSummary}
          <Card inset={false}>
            {!watchOnlyUpgradeTarget ? (
              <ChoiceButton
                icon="plus"
                title={t('accounts.add.create.title')}
                subtitle={t('accounts.add.create.subtitle')}
                onPress={() => chooseMode('create')}
              />
            ) : null}
            <ChoiceButton
              icon="fileText"
              title={t('accounts.add.importMnemonic.title')}
              subtitle={t('accounts.add.importMnemonic.subtitle')}
              onPress={() => chooseMode('import-mnemonic')}
            />
            <ChoiceButton
              icon="keyRound"
              last={!!watchOnlyUpgradeTarget}
              title={t('accounts.add.importSecret.title')}
              subtitle={t('accounts.add.importSecret.subtitle')}
              onPress={() => chooseMode('import-secret')}
            />
            {!watchOnlyUpgradeTarget ? (
              <>
                <ChoiceButton
                  icon="gitFork"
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
                  icon="eye"
                  last
                  title={t('accounts.add.watchOnly.title')}
                  subtitle={t('accounts.add.watchOnly.subtitle')}
                  onPress={() => chooseMode('watch-only')}
                />
              </>
            ) : null}
          </Card>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </View>
      </FlowShell>
    );
  }

  if (mode === 'watch-only') {
    return (
      <FlowShell title={t('accounts.add.watchOnly.title')} onBack={backToChoices} backDisabled={busy || !!scanTicket}>
        <View style={styles.formContent}>
          <Text style={styles.description}>{t('accounts.add.watchOnly.subtitle')}</Text>
          <Card inset={false} style={styles.formCard}>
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
            {scanner ? (
              <NativeButton
                label={t('accounts.add.watchOnly.scan')}
                variant="quiet"
                disabled={busy || !!scanTicket}
                onPress={() => openScanner()}
              />
            ) : null}
          </Card>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          <Button
            disabled={busy || !!scanTicket || address.trim().length === 0}
            label={t('accounts.add.watchOnly.action')}
            loading={busy}
            onPress={submitWatchOnly}
          />
        </View>
        {scanner && scanTicket ? (
          <RecipientScanSheet
            scanner={returningFromGrant.current ? { ...scanner, recheckPermissionOnly: true } : scanner}
            active={ownsScanner()}
            onClose={() => {
              if (ownsScanner()) closeScanner();
            }}
            onSelect={({ address: scanned }) => {
              if (!ownsScanner()) return;
              closeScanner();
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
  const importQrKind = isMnemonicImport ? 'mnemonic' : isSecretImport ? 'secret' : undefined;
  const importScanLabel = isMnemonicImport ? t('accounts.add.import.scanMnemonic') : t('accounts.add.import.scanSecret');
  const isHdDerive = mode === 'derive-hd';
  const mnemonicIndexValid = parseAccountImportIndex(mnemonicIndex) !== undefined;
  const mnemonicLanguageValid = isSupportedMnemonicImportLanguage(mnemonicLanguage);
  const importFormatReady =
    (!isSecretImport || secretFormat === 'valid') &&
    (!isMnemonicImport || (mnemonicFormat === 'valid' && mnemonicIndexValid && mnemonicLanguageValid));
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
        : t('accounts.add.create.newPassphraseIntro');

  const locked = busy || !!scanTicket || ticket !== undefined;
  const scanImportButton = scanner && importQrKind ? (
    <NativeIconButton
      label={importScanLabel}
      icon={<AppIcon name="scan" color={styles.fieldLabel.color} />}
      onPress={() => openScanner()}
      disabled={locked}
    />
  ) : null;
  const operation = isMnemonicImport
    ? 'importMnemonic'
    : isSecretImport
      ? 'importSecret'
      : isHdDerive
        ? 'deriveHd'
        : 'create';
  const creating = mode === 'create';
  const actionLabel = t(creating
    ? 'accounts.add.create.next'
    : watchOnlyUpgradeTarget ? 'accounts.upgrade.action' : `accounts.add.${operation}.action`);

  function continueToGeneration() {
    if (locked || promptEpochAtRender !== promptEpoch.current || !lifetime.active() || pendingAuthorization.current ||
        requiresExistingAppPassphrase(dependencies.repository) !== requiresCurrentPassphrase) return;
    setError(undefined);
    if (!requiresCurrentPassphrase) setGenerationOpen(true);
    if (requiresCurrentPassphrase) {
      pendingAuthorization.current = { dependencies, sourceIsCurrent: () => true, submit: submitCreate };
      open();
    }
  }

  function beginProtectedAction() {
    if (
      busy || scanOwner.current ||
      (creating && !generationOpen) ||
      promptEpochAtRender !== promptEpoch.current ||
      currentPromptDependencies.current !== dependencies ||
      pendingAuthorization.current ||
      !lifetime.active() ||
      !upgradeAvailable ||
      !protectionReady ||
      !importFormatReady ||
      !currentImportFormatIsValid()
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
        if (watchOnlyUpgradeTarget) {
          return dependencies.networkId === watchOnlyUpgradeTarget.networkId &&
            canUpgradeWatchOnlyAccount(dependencies.repository, watchOnlyUpgradeTarget);
        }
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
      setError(t(watchOnlyUpgradeTarget ? 'accounts.upgrade.unavailable' : 'accounts.add.deriveHd.error'));
      return;
    }
    const passphrase = currentPassphraseInput.current?.consume();
    if (!passphrase) return;
    // Import consumes the source material before awaiting the SDK. A retry needs fresh inputs.
    if (isMnemonicImport || isSecretImport) closePassphrasePrompt();
    return action.submit(passphrase);
  }

  const labelField = (
    <Field
      label={t('accounts.add.label')}
      value={label}
      onChangeText={value => { invalidatePromptOnEdit(); setLabel(value); }}
      placeholder={t('accounts.add.labelPlaceholder')}
      editable={!locked}
    />
  );
  function dismissAuthorization() {
    if (!ownsAuthorization(ticket)) return;
    setError(undefined);
    closePassphrasePrompt();
  }
  const authorizationPrompt = (
    <PassphrasePrompt
      verification
      description={creating ? t('accounts.add.create.existingPassphraseIntro') : undefined}
      error={ticket !== undefined ? error : undefined}
      visible={ticket !== undefined}
      inputRef={currentPassphraseInput}
      busy={busy}
      hasValue={currentPassphrasePresent}
      onPresenceChange={setCurrentPassphrasePresent}
      onConfirm={confirmProtectedAction}
      onCancel={dismissAuthorization}
      onExpire={dismissAuthorization}
    />
  );
  if (creating && (!generationOpen || requiresCurrentPassphrase)) {
    return (
      <FlowShell title={flowTitle} onBack={backToChoices} backDisabled={locked}>
        <View style={styles.formContent}>
          <Card inset={false} style={styles.formCard}>{labelField}</Card>
          {error && !ticket ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Button label={t('accounts.add.create.next')} onPress={continueToGeneration} disabled={locked} />
        </View>
        {authorizationPrompt}
      </FlowShell>
    );
  }

  return (
    <FlowShell
      title={creating
        ? t('accounts.add.newPassphrase')
        : flowTitle}
      onBack={creating ? backToCreateLabel : backToChoices}
      backDisabled={locked}
    >
      <View style={styles.formContent}>
        {watchOnlyUpgradeTarget ? upgradeTargetSummary : <Text style={styles.description}>{flowIntro}</Text>}
        <Card inset={false} style={styles.formCard}>
          {creating || watchOnlyUpgradeTarget ? null : labelField}
          {isSecretImport ? (
            <SensitiveField
              label={t('accounts.add.import.secret')}
              inputRef={secretInput}
              onTextChange={value => {
                invalidatePromptOnEdit();
                setSecretFormat(checkStellarSecretFormat(value, dependencies.validateStellarSecretChecksum));
              }}
              fieldError={secretFormat === 'invalid' ? t('accounts.add.import.invalidSecretFormat') : undefined}
              placeholder={t('accounts.add.import.secretPlaceholder')}
              editable={!locked}
              secureTextEntry
              autoCapitalize="characters"
              autoCorrect={false}
              scanAction={scanImportButton}
            />
          ) : null}
          {isHdDerive ? (
            <>
              <SelectField
                appearance="form"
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
                onTextChange={value => {
                  invalidatePromptOnEdit();
                  setMnemonicFormat(checkMnemonicWordFormat(value));
                }}
                fieldError={mnemonicFormat === 'invalid' ? t('accounts.add.import.invalidMnemonicFormat') : undefined}
                placeholder={t('accounts.add.import.mnemonicPlaceholder')}
                editable={!locked}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                scanAction={scanImportButton}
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
                fieldError={!mnemonicIndexValid ? t('accounts.add.import.invalidIndex') : undefined}
                value={mnemonicIndex}
                onChangeText={value => { invalidatePromptOnEdit(); setMnemonicIndex(value); }}
                placeholder="0"
                editable={!locked}
                keyboardType="number-pad"
              />
              <Field
                label={t('accounts.add.import.mnemonicLanguage')}
                fieldError={!mnemonicLanguageValid ? t('accounts.add.import.invalidMnemonicLanguage') : undefined}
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
        </Card>
        {error && ticket === undefined ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <Button
          disabled={
            locked ||
            !protectionReady ||
            !importFormatReady ||
            (isHdDerive && (hdSourceSignerId.length === 0 || hdPath === undefined))
          }
          label={actionLabel}
          loading={busy}
          onPress={beginProtectedAction}
        />
      </View>
      {authorizationPrompt}
      {scanner && scanTicket && importQrKind ? (
        <LocalQrScanSheet
          scanner={returningFromGrant.current ? { ...scanner, recheckPermissionOnly: true } : scanner}
          active={ownsScanner()}
          recoveryGalleryKind={watchOnlyUpgradeTarget ? undefined : importQrKind}
          isCurrent={ownsScanner}
          title={importScanLabel}
          purpose={t('accounts.add.import.scanPurpose')}
          invalidMessage={t(isMnemonicImport ? 'accounts.add.import.scanInvalidMnemonic' : 'accounts.add.import.scanInvalidSecret')}
          onAccept={value => {
            if (!ownsScanner()) return false;
            const parsed = readAccountImportQr(importQrKind, value, dependencies.validateStellarSecretChecksum);
            if (!parsed || !ownsScanner()) return false;
            const input = isMnemonicImport ? mnemonicInput : secretInput;
            if (!input.current?.replace(parsed)) return false;
            closeScanner();
            setError(undefined);
            return true;
          }}
          onClose={() => {
            if (ownsScanner()) closeScanner();
          }}
        />
      ) : null}
    </FlowShell>
  );
}

function Header({ title, onBack, disabled = false }: Readonly<{ title: string; onBack: () => void; disabled?: boolean }>) {
  const { t } = useLocalization();
  return <CenteredPageHeader compact title={title} backLabel={t('common.back')} onBack={onBack} backDisabled={disabled} />;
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
        <CenteredPageHeader compact title={title} backLabel="" />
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
  icon,
  title,
  subtitle,
  disabled = false,
  last,
  onPress,
}: Readonly<{
  icon: AppIconName;
  title: string;
  subtitle: string;
  disabled?: boolean;
  last?: boolean;
  onPress: () => void;
}>) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={title}
      accessibilityHint={subtitle}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choiceButton,
        last ? styles.choiceLast : undefined,
        disabled ? styles.disabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <View style={styles.choiceGlyphBox}>
        <AppIcon name={icon} size={18} color={styles.choiceGlyph.color} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceSubtitle}>{subtitle}</Text>
      </View>
      <AppIcon name="chevronRight" size={16} color={styles.choiceSubtitle.color} />
    </Pressable>
  );
}

function Field(props: React.ComponentProps<typeof TextInput> & { label: string; fieldError?: string }) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { label, fieldError, ...inputProps } = props;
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
      {fieldError ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{fieldError}</Text> : null}
    </View>
  );
}

function SensitiveField({ label, inputRef, fieldError, scanAction, ...props }: SensitiveTextInputProps & {
  label: string;
  fieldError?: string;
  scanAction?: React.ReactElement | null;
  inputRef: React.RefObject<SensitiveTextInputHandle | null>;
}) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const field = (
    <SensitiveTextInput
      {...props}
      ref={inputRef}
      accessibilityLabel={props.accessibilityLabel ?? label}
      placeholderTextColor={theme.colors.textTertiary}
      selectionColor={theme.colors.actionPrimary}
      style={[styles.input, scanAction && styles.scanInput, props.multiline && styles.multilineInput]}
    />
  );
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {scanAction ? (
        <View style={styles.scanField}>
          <View style={styles.scanInputSlot}>{field}</View>
          {scanAction}
        </View>
      ) : field}
      {fieldError ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{fieldError}</Text> : null}
    </View>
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

function readableImportError(
  error: unknown,
  t: ReturnType<typeof useLocalization>['t'],
  mode: 'import-secret' | 'import-mnemonic',
): string {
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
      'invalid-input': t(mode === 'import-mnemonic'
        ? 'accounts.add.import.invalidMnemonicMaterial'
        : 'accounts.add.import.invalidSecretFormat'),
      'default-account-persistence-failed': t('accounts.add.defaultError'),
      'watch-only-address-mismatch': t('accounts.upgrade.addressMismatch'),
      'watch-only-upgrade-unavailable': t('accounts.upgrade.unavailable'),
    },
  }).message;
}

function parseDerivationIndex(value: string): number {
  const index = parseAccountImportIndex(value);
  if (index === undefined) throw new Error('invalid-derivation-index');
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
    choiceLast: { borderBottomWidth: 0 },
    choiceButton: {
      minHeight: 76,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
      paddingHorizontal: 13,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
    },
    choiceGlyphBox: {
      width: 34,
      height: 34,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.background,
    },
    choiceGlyph: { color: theme.colors.textSecondary },
    choiceTitle: { color: theme.colors.textPrimary, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    choiceSubtitle: { color: theme.colors.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 4 },
    chevron: { color: theme.colors.textTertiary, fontSize: 28, fontWeight: '300' },
    flowScroll: { flexGrow: 1, paddingBottom: 22 },
    formContent: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
    formCard: { minWidth: 0, padding: 14, gap: 15 },
    description: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 20 },
    field: { gap: 7 },
    fieldError: { color: theme.colors.negativeStrong, fontSize: 12, lineHeight: 17 },
    fieldLabel: { color: theme.colors.textSecondary, fontSize: 12, lineHeight: 16, fontWeight: '600' },
    pathBox: { gap: 4 },
    pathLabel: { color: theme.colors.textSecondary, fontSize: 11, lineHeight: 15, fontWeight: '700' },
    pathValue: { color: theme.colors.textPrimary, fontSize: 14, lineHeight: 19, fontWeight: '700' },
    input: {
      minHeight: 48,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.background,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: theme.colors.textPrimary,
      fontSize: 14,
    },
    scanField: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 11,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.background,
    },
    scanInputSlot: { flex: 1, minWidth: 0 },
    scanInput: { borderWidth: 0, backgroundColor: 'transparent' },
    multilineInput: { minHeight: 100, fontSize: 13, textAlignVertical: 'top' },
    error: {
      borderRadius: 11,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.negativeStrong,
      padding: 12,
      color: theme.colors.negativeStrong,
      fontSize: 13,
      lineHeight: 20,
    },
    backupError: { marginHorizontal: theme.spacing.md, marginTop: 12 },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.68 },
  });
}
