import type { NewMnemonicOption } from '@capabilities/account/newMnemonicLength';
import { DraftMnemonicBackup } from './DraftMnemonicBackup';
import { useMnemonicDraftChoices } from './useMnemonicDraftChoices';
import { findPendingMnemonicDraft } from '@capabilities/account/pendingMnemonicDraft';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { NewPassphraseGuidance } from '../security/NewPassphraseGuidance/NewPassphraseGuidance';
import { AppIcon, type AppIconName } from '@ui/components/AppIcon';
import {
  checkMnemonicWordFormat,
  checkStellarSecretFormat,
  isSupportedMnemonicImportLanguage,
  parseAccountImportIndex,
  type ImportFormatStatus,
} from '@capabilities/account/accountImportFormat';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Screen } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { useLocalization } from '../../locale';

import {
  NEW_PROTECTION_PASSPHRASE_MIN_UNICODE_SCALARS,
  assessNewProtectionPassphrase,
  assertNewProtectionPassphrase,
} from '../../capabilities/application-security/newPassphrasePolicy';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../ui/theme';
import { completeMnemonicBackup, resolveOnboardingBootstrap } from './onboardingBootstrap';
import { PendingMnemonicBackupScreen } from './PendingMnemonicBackupScreen';
import { SensitiveTextInput, type SensitiveTextInputHandle, type SensitiveTextInputProps } from './SensitiveTextInput';
import { useSensitiveFlowLifetime, type SensitiveFlowRequest } from './useSensitiveFlowLifetime';
import { projectFeatureError } from '../featureError';
import {
  AccountProvisioningInProgressError,
  commitGeneratedMnemonicDraft,
  prepareGeneratedMnemonicDrafts,
  subscribeProtectedAccountProvisioning,
} from '../../capabilities/account/provisionAccount';
import type { OnboardingMethod } from './onboardingState';
import {
  runMnemonicImportOnboarding,
  runSecretImportOnboarding,
  runWatchOnlyOnboarding,
  type OnboardingProvisioningDependencies,
} from './runOnboardingProvisioning';

type Props = Readonly<{
  dependencies: OnboardingProvisioningDependencies;
  onComplete: () => void;
  onCancel?: () => void;
}>;

type GeneratedBackupState = { signerId: string; activationRetry?: true };

export function OnboardingScreen({ dependencies, onComplete, onCancel }: Props) {
  const theme = useAppTheme();
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [method, setMethod] = useState<OnboardingMethod>();
  const [label, setLabel] = useState('');
  const [generationOpen, setGenerationOpen] = useState(false);
  const [generatingMnemonic, setGeneratingMnemonic] = useState(false);
  const choices = useMnemonicDraftChoices();
  const [address, setAddress] = useState('');
  const [mnemonicIndex, setMnemonicIndex] = useState('0');
  const [mnemonicLanguage, setMnemonicLanguage] = useState('');
  const [secretFormat, setSecretFormat] = useState<ImportFormatStatus>('empty');
  const [mnemonicFormat, setMnemonicFormat] = useState<ImportFormatStatus>('empty');
  const [mnemonicReview, setMnemonicReview] = useState<Readonly<{ address: string }>>();
  const pendingMnemonicReview = useRef<
    { review: Readonly<{ address: string }>; owner: SensitiveFlowRequest; resolve?: (approved: boolean) => void } | undefined
  >(undefined);
  const secretInput = useRef<SensitiveTextInputHandle>(null);
  const mnemonicInput = useRef<SensitiveTextInputHandle>(null);
  const mnemonicPassphraseInput = useRef<SensitiveTextInputHandle>(null);
  const passphraseInput = useRef<SensitiveTextInputHandle>(null);
  const confirmationInput = useRef<SensitiveTextInputHandle>(null);
  const [generatedBackup, setGeneratedBackup] = useState<GeneratedBackupState>();
  const [error, setError] = useState<string>();
  const [shortRiskAccepted, setShortRiskAccepted] = useState(false);
  const [passphraseAssessment, setPassphraseAssessment] = useState(() => assessNewProtectionPassphrase(''));
  const [passphraseConfirmationMatches, setPassphraseConfirmationMatches] = useState(false);
  const lifetime = useSensitiveFlowLifetime(clearOwnedMaterial, resumePersistedBackup, dependencies);
  const { busy, retire, resumeWhenIdle, active: isFlowActive } = lifetime;
  useEffect(() => subscribeProtectedAccountProvisioning(dependencies.repository, resumeWhenIdle), [dependencies.repository, resumeWhenIdle]);
  const passphraseReady =
    !passphraseAssessment.rejection &&
    (passphraseAssessment.meetsMinimum || shortRiskAccepted) &&
    passphraseConfirmationMatches;
  const indexValid = parseAccountImportIndex(mnemonicIndex) !== undefined;
  const languageValid = isSupportedMnemonicImportLanguage(mnemonicLanguage);
  const importFormatReady =
    (method !== 'import-secret' || secretFormat === 'valid') &&
    (method !== 'import-mnemonic' || (mnemonicFormat === 'valid' && indexValid && languageValid));

  function chooseMethod(nextMethod: OnboardingMethod) {
    lifetime.retire();
    setGeneratedBackup(undefined);
    setError(undefined);
    setGenerationOpen(false);
    setMnemonicIndex('0');
    setMnemonicLanguage('');
    setMethod(nextMethod);
  }

  function returnToMethodSelection() {
    lifetime.retire();
    setAddress('');
    setError(undefined);
    setMethod(undefined);
  }

  const backToCreateLabel = useCallback(() => {
    retire();
    setGenerationOpen(false);
  }, [retire]);
  useEffect(() => {
    if (method !== 'generate-mnemonic' || !generationOpen || generatedBackup) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isFlowActive()) return false;
      backToCreateLabel();
      return true;
    });
    return () => subscription.remove();
  }, [backToCreateLabel, generatedBackup, generationOpen, isFlowActive, method]);

  function clearOwnedMaterial(updateUi: boolean) {
    for (const input of [secretInput, mnemonicInput, mnemonicPassphraseInput, passphraseInput, confirmationInput]) {
      input.current?.clear(false);
    }
    const pendingReview = pendingMnemonicReview.current;
    pendingMnemonicReview.current = undefined;
    pendingReview?.resolve?.(false);
    choices.clear(updateUi);
    if (updateUi) {
      setGeneratingMnemonic(false);
      setMnemonicReview(undefined);
      setSecretFormat('empty');
      setMnemonicFormat('empty');
      setPassphraseAssessment(assessNewProtectionPassphrase(''));
      setPassphraseConfirmationMatches(false);
      setShortRiskAccepted(false);
      setError(undefined);
    }
  }

  function resumePersistedBackup() {
    try {
      const bootstrap = resolveOnboardingBootstrap(dependencies);
      if (bootstrap.kind === 'pending-mnemonic-backup') {
        setError(undefined);
        setGeneratedBackup(current => current?.signerId === bootstrap.signerId
          ? current : { signerId: bootstrap.signerId });
      } else {
        setGeneratedBackup(undefined);
        if (bootstrap.kind === 'ready') {
          // A retired import may still persist. Refresh the public bootstrap;
          // do not strand a now-populated wallet in first-run setup.
          onComplete();
        }
      }
    } catch (caught) {
      setError(readableError(caught));
    }
  }

  async function reviewMnemonicAddress(publicAddress: string, owner: SensitiveFlowRequest) {
    const assertCurrent = () => {
      if (!lifetime.isCurrent(owner)) throw new Error('mnemonic-address-review-retired');
    };
    assertCurrent();
    const approved = await new Promise<boolean>(resolve => {
      const review = { address: publicAddress };
      pendingMnemonicReview.current = { review, owner, resolve };
      setMnemonicReview(review);
    });
    if (!approved) throw new Error('mnemonic-address-review-retired');
    return assertCurrent;
  }

  function confirmMnemonicAddress() {
    const pending = pendingMnemonicReview.current;
    if (!pending?.resolve || pending.review !== mnemonicReview) return;
    pendingMnemonicReview.current = { review: pending.review, owner: pending.owner };
    setMnemonicReview(undefined);
    pending.resolve(true);
  }

  function cancelMnemonicReview() {
    if (mnemonicReview && pendingMnemonicReview.current?.review === mnemonicReview) lifetime.retire();
  }

  async function submit() {
    if (!method || !importFormatReady || (method === 'generate-mnemonic' && !generationOpen)) return;
    if (method === 'import-secret' &&
      checkStellarSecretFormat(secretInput.current?.read() ?? '', dependencies.validateStellarSecretChecksum) !== 'valid') return;
    if (method === 'import-mnemonic' && checkMnemonicWordFormat(mnemonicInput.current?.read() ?? '') !== 'valid') return;
    const owner = lifetime.begin();
    if (!owner) return;
    const riskAccepted = shortRiskAccepted;
    const secret = secretInput.current?.consume() ?? '';
    const mnemonic = mnemonicInput.current?.consume() ?? '';
    const mnemonicPassphrase = mnemonicPassphraseInput.current?.consume() ?? '';
    const appPassphrase = passphraseInput.current?.consume() ?? '';
    const confirmPassphrase = confirmationInput.current?.consume() ?? '';
    let reconcileProvisioning = false;
    setError(undefined);

    try {
      if (method === 'watch-only') {
        await runWatchOnlyOnboarding(dependencies, { address, label });
        if (lifetime.isCurrent(owner)) onComplete();
        return;
      }

      assertNewProtectionPassphrase(appPassphrase, riskAccepted);
      if (appPassphrase !== confirmPassphrase) throw new Error('app-passphrase-confirmation-mismatch');

      if (method === 'import-secret') {
        await runSecretImportOnboarding(dependencies, {
          secret,
          appPassphrase,
          shortPassphraseRiskAccepted: riskAccepted,
          label,
        });
        if (lifetime.isCurrent(owner)) onComplete();
        return;
      }

      if (method === 'import-mnemonic') {
        const language = mnemonicLanguage.trim();
        await runMnemonicImportOnboarding(
          dependencies,
          {
            mnemonic,
            mnemonicPassphrase,
            index: parseMnemonicIndex(mnemonicIndex),
            ...(language ? { language } : {}),
            appPassphrase,
            shortPassphraseRiskAccepted: riskAccepted,
            label,
          },
          publicAddress => reviewMnemonicAddress(publicAddress, owner),
        );
        if (lifetime.isCurrent(owner)) onComplete();
        return;
      }

      setGeneratingMnemonic(true);
      const prepared = await prepareGeneratedMnemonicDrafts(dependencies, {
        networkId: dependencies.networkId, label, appPassphrase, confirmAppPassphrase: confirmPassphrase,
        shortPassphraseRiskAccepted: riskAccepted,
      }, () => {
        if (!lifetime.isCurrent(owner)) throw new Error('user-cancel');
      });
      if (lifetime.isCurrent(owner)) choices.load(prepared);
    } catch (caught) {
      reconcileProvisioning = caught instanceof AccountProvisioningInProgressError;
      if (lifetime.isCurrent(owner)) {
        setError(caught instanceof Error && caught.message === 'invalid-derivation-index'
          ? t('accounts.add.import.invalidIndex')
          : readableError(caught));
      }
    } finally {
      const retired = !lifetime.isCurrent(owner);
      if (!retired && method === 'generate-mnemonic') setGeneratingMnemonic(false);
      if (pendingMnemonicReview.current?.owner === owner) pendingMnemonicReview.current = undefined;
      lifetime.finish(owner);
      if (retired || reconcileProvisioning) {
        lifetime.resume(reconcileProvisioning ? 'provisioning' : undefined);
      }
    }
  }

  async function saveNewBackup(option: NewMnemonicOption, later: boolean): Promise<boolean> {
    const draft = choices.read(option);
    if (!draft) return false;
    const owner = lifetime.begin();
    if (!owner) return false;
    setError(undefined);
    let signerId: string | undefined;
    try {
      const saved = await commitGeneratedMnemonicDraft(dependencies, draft, dependencies.networkId, () => {
        if (!lifetime.isCurrent(owner) || choices.read(option) !== draft) throw new Error('user-cancel');
      }, later ? 'deferred' : 'pending');
      signerId = saved.signer.id;
      if (!lifetime.isCurrent(owner)) return true;
      choices.clear(true);
      if (later) onComplete();
      else await completeMnemonicBackup(dependencies, signerId, onComplete);
      return true;
    } catch (caught) {
      if (lifetime.isCurrent(owner)) {
        if (signerId) setGeneratedBackup({ signerId, ...(later ? { activationRetry: true } : {}) });
        setError(readableError(caught));
      }
      return signerId !== undefined;
    } finally {
      const retired = !lifetime.isCurrent(owner);
      lifetime.finish(owner);
      if (retired && signerId) lifetime.resume('provisioning');
    }
  }

  function discardCompleted() {
    lifetime.retire();
    setGeneratedBackup(undefined);
    setMethod(undefined);
    onComplete();
  }

  if (generatedBackup?.activationRetry) {
    return (
      <FlowShell title={t('accounts.add.create.title')}>
        <View style={styles.formContent}>
          {error ? <ErrorText message={error} /> : null}
          <NativeButton label={t('common.retry')} disabled={busy} onPress={() => {
            const owner = lifetime.begin();
            if (!owner) return;
            try {
              onComplete();
              if (lifetime.isCurrent(owner)) setGeneratedBackup(undefined);
            } catch (caught) {
              if (lifetime.isCurrent(owner)) setError(readableError(caught));
            } finally {
              lifetime.finish(owner);
            }
          }} />
        </View>
      </FlowShell>
    );
  }
  if (generatedBackup) {
    const pending = findPendingMnemonicDraft(dependencies.repository);
    return <PendingMnemonicBackupScreen dependencies={dependencies} signerId={generatedBackup.signerId} disabled={busy}
      draft={pending?.signerId === generatedBackup.signerId ? pending : undefined} onDiscarded={discardCompleted}
      completionError={error} onComplete={onComplete} />;
  }

  if (choices.ready || generatingMnemonic) {
    return (
      <DraftMnemonicBackup
        loading={!choices.ready}
        disabled={busy}
        onBack={backToCreateLabel}
        footer={error ? <ErrorText message={error} /> : null}
        readPhrase={choices.readPhrase}
        onRefresh={(option, credential) => choices.refresh(dependencies, lifetime, option, credential)}
        onSave={saveNewBackup}
      />
    );
  }

  if (mnemonicReview) {
    return (
      <FlowShell title={t('onboarding.restoreReview.title')} onBack={cancelMnemonicReview}>
        <View style={styles.formContent}>
          <Text style={styles.formIntro}>{t('onboarding.restoreReview.description')}</Text>
          <Text selectable style={styles.formIntro}>{mnemonicReview.address}</Text>
        </View>
        <View style={styles.footer}>
          <PrimaryButton label={t('onboarding.restoreReview.confirm')} onPress={confirmMnemonicAddress} />
        </View>
      </FlowShell>
    );
  }

  if (!method) {
    return (
      <Screen scrollable={false} contentInset="none">
        <View style={styles.brandHeader}>
          <View style={styles.brandLockup}>
            <AppBrandMark />
            <Text style={styles.brand}>Fresnica</Text>
          </View>
          {onCancel ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => { lifetime.retire(); onCancel(); }}
              style={({ pressed }) => [styles.cancelButton, pressed ? styles.pressed : undefined]}
            >
              <Text style={styles.cancelText}>{t('common.cancel')}</Text>
            </Pressable>
          ) : null}
        </View>
        <ScrollView contentContainerStyle={styles.methodScreen} showsVerticalScrollIndicator={false}>
          <View style={styles.introPanel}>
            <Text style={styles.introEyebrow}>{t('onboarding.stellarWallet')}</Text>
            <Text style={styles.introTitle}>{t('onboarding.setupTitle')}</Text>
            <Text style={styles.introBody}>{t('onboarding.chooseMethod')}</Text>
          </View>

          <View style={styles.methodSection}>
            <ChoiceButton
              icon="plus"
              title={t('accounts.add.create.title')}
              subtitle={t('accounts.add.create.subtitle')}
              primary
              onPress={() => chooseMethod('generate-mnemonic')}
            />
            <ChoiceButton
              icon="fileText"
              title={t('accounts.add.importMnemonic.title')}
              subtitle={t('accounts.add.importMnemonic.subtitle')}
              onPress={() => chooseMethod('import-mnemonic')}
            />
            <ChoiceButton
              icon="keyRound"
              title={t('accounts.add.importSecret.title')}
              subtitle={t('accounts.add.importSecret.subtitle')}
              onPress={() => chooseMethod('import-secret')}
            />
            <ChoiceButton
              icon="eye"
              title={t('accounts.add.watchOnly.title')}
              subtitle={t('accounts.add.watchOnly.subtitle')}
              onPress={() => chooseMethod('watch-only')}
            />
          </View>
        </ScrollView>
      </Screen>
    );
  }

  const creating = method === 'generate-mnemonic';
  const labelField = (
    <Field label={t('accounts.add.label')} value={label} onChangeText={setLabel} placeholder={t('onboarding.primaryAccount')} />
  );
  if (creating && !generationOpen) {
    return (
      <FlowShell title={methodTitle(method, t)} onBack={returnToMethodSelection}>
        <View style={styles.formContent}>{labelField}</View>
        <View style={styles.footer}>
          <PrimaryButton label={t('accounts.add.create.next')} onPress={() => setGenerationOpen(true)} disabled={busy} />
        </View>
      </FlowShell>
    );
  }

  return (
    <FlowShell
      title={creating ? t('accounts.add.newPassphrase') : methodTitle(method, t)}
      onBack={creating ? backToCreateLabel : returnToMethodSelection}
    >
      <View style={styles.formContent}>
        <Text style={styles.formIntro}>{methodDescription(method, t)}</Text>
        {creating ? null : labelField}

        {method === 'watch-only' ? (
          <Field
            label={t('accounts.add.watchOnly.address')}
            value={address}
            onChangeText={setAddress}
            placeholder={t('accounts.add.watchOnly.addressPlaceholder')}
            autoCapitalize="characters"
          />
        ) : null}

        {method === 'import-secret' ? (
          <SensitiveField
            label={t('accounts.add.import.secret')}
            inputRef={secretInput}
            onTextChange={value => setSecretFormat(checkStellarSecretFormat(value, dependencies.validateStellarSecretChecksum))}
            fieldError={secretFormat === 'invalid' ? t('accounts.add.import.invalidSecretFormat') : undefined}
            editable={!busy}
            placeholder={t('accounts.add.import.secretPlaceholder')}
            secureTextEntry
            autoCapitalize="characters"
          />
        ) : null}

        {method === 'import-mnemonic' ? (
          <>
            <SensitiveField
              label={t('accounts.add.import.mnemonic')}
              inputRef={mnemonicInput}
              onTextChange={value => setMnemonicFormat(checkMnemonicWordFormat(value))}
              fieldError={mnemonicFormat === 'invalid' ? t('accounts.add.import.invalidMnemonicFormat') : undefined}
              editable={!busy}
              placeholder={t('accounts.add.import.mnemonicPlaceholder')}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
            />
            <SensitiveField
              label={t('accounts.add.import.mnemonicPassphrase')}
              inputRef={mnemonicPassphraseInput}
              editable={!busy}
              placeholder={t('accounts.add.import.mnemonicPassphrasePlaceholder')}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Field
              label={t('accounts.add.import.mnemonicIndex')}
              fieldError={!indexValid ? t('accounts.add.import.invalidIndex') : undefined}
              value={mnemonicIndex}
              onChangeText={setMnemonicIndex}
              editable={!busy}
              keyboardType="number-pad"
              placeholder="0"
            />
            <Field
              label={t('accounts.add.import.mnemonicLanguage')}
              fieldError={!languageValid ? t('accounts.add.import.invalidMnemonicLanguage') : undefined}
              value={mnemonicLanguage}
              onChangeText={setMnemonicLanguage}
              editable={!busy}
              placeholder={t('accounts.add.import.mnemonicLanguagePlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </>
        ) : null}

        {method !== 'watch-only' ? (
          <>
            <SensitiveField
              label={t('onboarding.appPassphrase')}
              inputRef={passphraseInput}
              editable={!busy}
              onTextChange={value => {
                setPassphraseAssessment(assessNewProtectionPassphrase(value));
                setPassphraseConfirmationMatches(!!value && value === confirmationInput.current?.read());
                setShortRiskAccepted(false);
              }}
              placeholder={t('accounts.add.newPassphrasePlaceholder')}
              secureTextEntry
              autoCapitalize="none"
            />
            <SensitiveField
              label={t('accounts.add.confirmPassphrase')}
              inputRef={confirmationInput}
              editable={!busy}
              onTextChange={value => setPassphraseConfirmationMatches(!!value && value === passphraseInput.current?.read())}
              placeholder={t('accounts.add.confirmPassphrasePlaceholder')}
              secureTextEntry
              autoCapitalize="none"
            />
            <NewPassphraseGuidance
              assessment={passphraseAssessment}
              accepted={shortRiskAccepted}
              disabled={busy}
              onAccept={setShortRiskAccepted}
            />
            <PassphraseRequirements
              unicodeScalarCount={passphraseAssessment.unicodeScalarCount}
              meetsMinimum={passphraseAssessment.meetsMinimum}
              confirmationMatches={passphraseConfirmationMatches}
            />
          </>
        ) : null}

        {error ? <ErrorText message={error} /> : null}
      </View>
      <View style={styles.footer}>
        <PrimaryButton
          label={creating ? t('accounts.add.create.next') : submitLabel(method)}
          onPress={() => void submit()}
          disabled={busy || !importFormatReady || (method !== 'watch-only' && !passphraseReady)}
        />
        {busy ? <ActivityIndicator color={theme.colors.actionPrimary} style={styles.busy} /> : null}
      </View>
    </FlowShell>
  );
}

function FlowShell({
  title,
  onBack,
  compact,
  backDisabled,
  children,
}: React.PropsWithChildren<Readonly<{ title: string; onBack?: () => void; compact?: boolean; backDisabled?: boolean }>>) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={title} backLabel={t('common.back')} onBack={onBack} compact={compact} backDisabled={backDisabled} />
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

function Field(props: React.ComponentProps<typeof TextInput> & { label: string; fieldError?: string }) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { label, multiline, fieldError, ...inputProps } = props;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...inputProps}
        multiline={multiline}
        placeholderTextColor={theme.colors.textTertiary}
        selectionColor={theme.colors.actionPrimary}
        style={[styles.input, multiline ? styles.multiline : undefined]}
      />
      {fieldError ? <Text accessibilityLiveRegion="polite" style={styles.inlineError}>{fieldError}</Text> : null}
    </View>
  );
}

function SensitiveField({ label, inputRef, multiline, fieldError, ...props }: SensitiveTextInputProps & {
  label: string;
  fieldError?: string;
  inputRef: React.RefObject<SensitiveTextInputHandle | null>;
}) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <SensitiveTextInput
        {...props}
        ref={inputRef}
        accessibilityLabel={label}
        multiline={multiline}
        placeholderTextColor={theme.colors.textTertiary}
        selectionColor={theme.colors.actionPrimary}
        style={[styles.input, multiline ? styles.multiline : undefined]}
      />
      {fieldError ? <Text accessibilityLiveRegion="polite" style={styles.inlineError}>{fieldError}</Text> : null}
    </View>
  );
}

function PassphraseRequirements({
  unicodeScalarCount,
  meetsMinimum,
  confirmationMatches,
}: Readonly<{
  unicodeScalarCount: number;
  meetsMinimum: boolean;
  confirmationMatches: boolean;
}>) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();

  return (
    <View style={styles.passphraseGuide}>
      <View style={styles.requirementRow}>
        <Text style={meetsMinimum ? styles.requirementMet : styles.requirementPending}>{meetsMinimum ? '✓' : '○'}</Text>
        <Text style={styles.requirementText}>
          {t('onboarding.passphraseCount', {
            count: unicodeScalarCount,
            minimum: NEW_PROTECTION_PASSPHRASE_MIN_UNICODE_SCALARS,
          })}
        </Text>
      </View>
      <View style={styles.requirementRow}>
        <Text style={confirmationMatches ? styles.requirementMet : styles.requirementPending}>
          {confirmationMatches ? '✓' : '○'}
        </Text>
        <Text style={styles.requirementText}>{t('onboarding.confirmationMatches')}</Text>
      </View>
      <Text style={styles.passphrasePolicyText}>
        {t('security.policy.keys')}
      </Text>
    </View>
  );
}

function ChoiceButton(props: {
  icon: AppIconName;
  title: string;
  subtitle: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.choice,
        props.primary ? undefined : styles.choiceDivider,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <View style={styles.choiceIcon}>
        <AppIcon name={props.icon} size={18} color={styles.choiceGlyph.color} />
      </View>
      <View style={styles.choiceText}>
        <Text style={styles.choiceTitle}>{props.title}</Text>
        <Text style={styles.choiceSubtitle}>
          {props.subtitle}
        </Text>
      </View>
      <AppIcon name="chevronRight" size={16} color={styles.choiceSubtitle.color} />
    </Pressable>
  );
}

function PrimaryButton(props: { label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        props.disabled ? styles.disabled : undefined,
        pressed ? styles.primaryButtonPressed : undefined,
      ]}
    >
      <Text style={styles.primaryButtonText}>{props.label}</Text>
    </Pressable>
  );
}

function ErrorText({ message }: Readonly<{ message: string }>) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.errorBox}>
      <Text style={styles.error}>{message}</Text>
    </View>
  );
}

function methodTitle(method: OnboardingMethod, t: ReturnType<typeof useLocalization>['t']): string {
  switch (method) {
    case 'generate-mnemonic':
      return t('accounts.add.create.title');
    case 'import-mnemonic':
      return t('accounts.add.importMnemonic.title');
    case 'import-secret':
      return t('accounts.add.importSecret.title');
    case 'watch-only':
      return t('accounts.add.watchOnly.title');
  }
}

function methodDescription(method: OnboardingMethod, t: ReturnType<typeof useLocalization>['t']): string {
  switch (method) {
    case 'generate-mnemonic':
      return t('onboarding.createDescription');
    case 'import-mnemonic':
      return t('onboarding.importMnemonicDescription');
    case 'import-secret':
      return t('accounts.add.importSecret.subtitle');
    case 'watch-only':
      return t('accounts.add.watchOnly.subtitle');
  }
}

function parseMnemonicIndex(value: string): number {
  const index = parseAccountImportIndex(value);
  if (index === undefined) throw new Error('invalid-derivation-index');
  return index;
}

function submitLabel(method: OnboardingMethod): string {
  return method === 'watch-only' ? 'Add account' : 'Continue';
}

function readableError(error: unknown): string {
  return projectFeatureError(error, { fallbackMessage: 'Unable to continue.' }).message;
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    inlineError: { color: theme.colors.negativeStrong, fontSize: 12, lineHeight: 17 },
    brandHeader: {
      minHeight: 62,
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    brandLockup: { flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
    brand: {
      flexShrink: 1,
      color: theme.colors.textPrimary,
      fontSize: 25,
      lineHeight: 30,
      fontWeight: '800',
      letterSpacing: -0.7,
    },
    cancelButton: { paddingHorizontal: 4, paddingVertical: 8 },
    cancelText: { color: theme.colors.textSecondary, fontSize: 14, fontWeight: '700' },
    methodScreen: { flexGrow: 1, paddingBottom: 24 },
    introPanel: { marginHorizontal: 16, paddingTop: 16, paddingHorizontal: 4, paddingBottom: 4 },
    introEyebrow: {
      color: theme.colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
      fontWeight: '600',
      letterSpacing: 1.32,
      marginBottom: 8,
    },
    introTitle: { color: theme.colors.textPrimary, fontSize: 24, lineHeight: 32, fontWeight: '700', letterSpacing: -0.5 },
    introBody: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 8 },
    methodSection: { marginHorizontal: 16, marginTop: 12, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 16, backgroundColor: theme.colors.surface },
    choice: {
      minHeight: 76,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingHorizontal: 13,
      paddingVertical: 12,
    },
    choiceDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
    choiceIcon: {
      width: 34,
      height: 34,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.background,
    },
    choiceGlyph: { color: theme.colors.textSecondary },
    choiceText: { flex: 1, minWidth: 0 },
    choiceTitle: { color: theme.colors.textPrimary, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    choiceSubtitle: { color: theme.colors.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 4 },
    flowHeader: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
      paddingHorizontal: 10,
    },
    headerSide: { width: 46, alignItems: 'center' },
    backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    backGlyph: { color: theme.colors.secondary, fontSize: 35, lineHeight: 38, fontWeight: '300', marginTop: -3 },
    flowTitle: {
      flex: 1,
      textAlign: 'center',
      color: theme.colors.textPrimary,
      fontSize: 16,
      lineHeight: 21,
      fontWeight: '800',
    },
    flowScroll: { flexGrow: 1, paddingBottom: 24 },
    formContent: { padding: 20, gap: 17 },
    formIntro: { color: theme.colors.textSecondary, fontSize: 14, lineHeight: 21, marginBottom: 2 },
    field: { gap: 7 },
    label: { color: theme.colors.textPrimary, fontSize: 13, lineHeight: 17, fontWeight: '700' },
    input: {
      minHeight: 44,
      borderRadius: 11,
      backgroundColor: theme.colors.background,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: theme.colors.textPrimary,
      fontSize: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    multiline: { minHeight: 116, textAlignVertical: 'top' },
    passphraseGuide: {
      borderRadius: 10,
      backgroundColor: theme.colors.surfaceMuted,
      padding: 12,
      gap: 7,
    },
    requirementRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    requirementMet: { color: theme.colors.positive, fontSize: 14, lineHeight: 18, fontWeight: '800' },
    requirementPending: { color: theme.colors.textTertiary, fontSize: 14, lineHeight: 18, fontWeight: '800' },
    requirementText: { flex: 1, color: theme.colors.textSecondary, fontSize: 11, lineHeight: 16 },
    passphrasePolicyText: {
      color: theme.colors.textSecondary,
      fontSize: 10,
      lineHeight: 15,
      marginTop: 2,
    },
    footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 6 },
    primaryButton: {
      minHeight: 48,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimary,
      paddingHorizontal: 18,
      paddingVertical: theme.spacing.sm,
    },
    primaryButtonPressed: { backgroundColor: theme.colors.actionPrimaryPressed },
    primaryButtonText: {
      textAlign: 'center',
      color: theme.colors.onActionPrimary,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '800',
    },
    disabled: { opacity: 0.45 },
    busy: { marginTop: 10 },
    errorBox: {
      marginHorizontal: 20,
      marginTop: 14,
      borderRadius: 9,
      backgroundColor: theme.colors.negativeMuted,
      padding: 11,
    },
    error: { color: theme.colors.negativeStrong, fontSize: 12, lineHeight: 18, fontWeight: '600' },
    pressed: { opacity: 0.68 },
  });
}
