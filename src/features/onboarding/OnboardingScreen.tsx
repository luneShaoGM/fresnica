import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { NewPassphraseGuidance } from '../security/NewPassphraseGuidance/NewPassphraseGuidance';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Screen } from '@ui/components';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { useLocalization } from '../../locale';

import {
  NEW_PROTECTION_PASSPHRASE_MIN_UNICODE_SCALARS,
  assessNewProtectionPassphrase,
  assertNewProtectionPassphrase,
} from '../../capabilities/application-security/newPassphrasePolicy';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../ui/theme';
import { completeMnemonicBackup, resolveOnboardingBootstrap } from './onboardingBootstrap';
import { MnemonicBackupVerification, type MnemonicBackupVerificationHandle } from './MnemonicBackupVerification';
import { PendingMnemonicBackupScreen } from './PendingMnemonicBackupScreen';
import { SensitiveTextInput, type SensitiveTextInputHandle, type SensitiveTextInputProps } from './SensitiveTextInput';
import { useSensitiveFlowLifetime, type SensitiveFlowRequest } from './useSensitiveFlowLifetime';
import { projectFeatureError } from '../featureError';
import { AccountProvisioningInProgressError, subscribeProtectedAccountProvisioning } from '../../capabilities/account/provisionAccount';
import type { OnboardingMethod } from './onboardingState';
import {
  runGeneratedMnemonicOnboarding,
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

type GeneratedBackupState = {
  signerId: string;
  visible: boolean;
};

export function OnboardingScreen({ dependencies, onComplete, onCancel }: Props) {
  const theme = useAppTheme();
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [method, setMethod] = useState<OnboardingMethod>();
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [mnemonicIndex, setMnemonicIndex] = useState('0');
  const [mnemonicLanguage, setMnemonicLanguage] = useState('');
  const [mnemonicReview, setMnemonicReview] = useState<Readonly<{ address: string }>>();
  const pendingMnemonicReview = useRef<
    { review: Readonly<{ address: string }>; owner: SensitiveFlowRequest; resolve?: (approved: boolean) => void } | undefined
  >(undefined);
  const secretInput = useRef<SensitiveTextInputHandle>(null);
  const mnemonicInput = useRef<SensitiveTextInputHandle>(null);
  const mnemonicPassphraseInput = useRef<SensitiveTextInputHandle>(null);
  const passphraseInput = useRef<SensitiveTextInputHandle>(null);
  const confirmationInput = useRef<SensitiveTextInputHandle>(null);
  const verifier = useRef<MnemonicBackupVerificationHandle>(null);
  const pendingPhrase = useRef<{ mnemonic: string; owner: SensitiveFlowRequest } | undefined>(undefined);
  const [generatedBackup, setGeneratedBackup] = useState<GeneratedBackupState>();
  const [error, setError] = useState<string>();
  const [shortRiskAccepted, setShortRiskAccepted] = useState(false);
  const [passphraseAssessment, setPassphraseAssessment] = useState(() => assessNewProtectionPassphrase(''));
  const [passphraseConfirmationMatches, setPassphraseConfirmationMatches] = useState(false);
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
  const passphraseReady =
    !passphraseAssessment.rejection &&
    (passphraseAssessment.meetsMinimum || shortRiskAccepted) &&
    passphraseConfirmationMatches;

  function chooseMethod(nextMethod: OnboardingMethod) {
    lifetime.retire();
    setGeneratedBackup(undefined);
    setError(undefined);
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

  function clearOwnedMaterial(updateUi: boolean) {
    for (const input of [secretInput, mnemonicInput, mnemonicPassphraseInput, passphraseInput, confirmationInput]) {
      input.current?.clear(false);
    }
    const pendingReview = pendingMnemonicReview.current;
    pendingMnemonicReview.current = undefined;
    pendingReview?.resolve?.(false);
    pendingPhrase.current = undefined;
    verifier.current?.clear(updateUi);
    if (updateUi) {
      setMnemonicReview(undefined);
      setPassphraseAssessment(assessNewProtectionPassphrase(''));
      setPassphraseConfirmationMatches(false);
      setShortRiskAccepted(false);
      setGeneratedBackup(current => current ? { ...current, visible: false } : current);
      setError(undefined);
    }
  }

  function resumePersistedBackup() {
    try {
      const bootstrap = resolveOnboardingBootstrap(dependencies);
      if (bootstrap.kind === 'pending-mnemonic-backup') {
        setError(undefined);
        setGeneratedBackup(current => current?.signerId === bootstrap.signerId
          ? current : { signerId: bootstrap.signerId, visible: false });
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
    if (!method) return;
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

      const result = await runGeneratedMnemonicOnboarding(dependencies, {
        language: 'english',
        strength: 128,
        mnemonicPassphrase: '',
        index: 0,
        appPassphrase,
        shortPassphraseRiskAccepted: riskAccepted,
        label,
      });

      if (lifetime.isCurrent(owner)) {
        pendingPhrase.current = { mnemonic: result.backup.mnemonic, owner };
        setGeneratedBackup({ signerId: result.account.signer.id, visible: true });
      }
    } catch (caught) {
      reconcileProvisioning = caught instanceof AccountProvisioningInProgressError;
      if (lifetime.isCurrent(owner)) {
        setError(caught instanceof Error && caught.message === 'invalid-derivation-index'
          ? t('accounts.add.import.invalidIndex')
          : readableError(caught));
      }
    } finally {
      const retired = !lifetime.isCurrent(owner);
      if (pendingMnemonicReview.current?.owner === owner) pendingMnemonicReview.current = undefined;
      lifetime.finish(owner);
      if (retired || method === 'generate-mnemonic' || reconcileProvisioning) {
        lifetime.resume(reconcileProvisioning ? 'provisioning' : undefined);
      }
    }
  }

  async function confirmGeneratedBackup() {
    if (!generatedBackup) return;
    const owner = lifetime.begin();
    if (!owner) return;
    pendingPhrase.current = undefined;
    verifier.current?.clear();
    setGeneratedBackup(current => current ? { ...current, visible: false } : current);
    setError(undefined);
    try {
      await completeMnemonicBackup(dependencies, generatedBackup.signerId, onComplete);
      if (lifetime.isCurrent(owner)) {
        pendingPhrase.current = undefined;
        verifier.current?.clear();
        setGeneratedBackup(undefined);
      }
    } catch (caught) {
      if (lifetime.isCurrent(owner)) setError(readableError(caught));
    } finally {
      lifetime.finish(owner);
    }
  }

  if (generatedBackup && !generatedBackup.visible) {
    return <PendingMnemonicBackupScreen dependencies={dependencies} signerId={generatedBackup.signerId} disabled={busy}
      completionError={error} onComplete={onComplete} />;
  }

  if (generatedBackup) {
    return (
      <FlowShell title={t('accounts.add.import.mnemonic')}>
        <View style={styles.backupHero}>
          <View style={styles.shieldMark}>
            <Text allowFontScaling={false} accessible={false} style={styles.shieldGlyph}>
              ✓
            </Text>
          </View>
          <Text style={styles.heroTitle}>{t('accounts.add.backup.title')}</Text>
          <Text style={styles.heroBody}>
            {t('accounts.add.backup.body')}
          </Text>
        </View>
        <MnemonicBackupVerification ref={attachVerifier} disabled={busy} onVerified={confirmGeneratedBackup} />
        {error ? <ErrorText message={error} /> : null}
      </FlowShell>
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
            <View style={styles.decorCircleLarge} />
            <View style={styles.decorCircleSmall} />
            <Text style={styles.introEyebrow}>{t('onboarding.stellarWallet')}</Text>
            <Text style={styles.introTitle}>{t('onboarding.setupTitle')}</Text>
            <Text style={styles.introBody}>{t('onboarding.chooseMethod')}</Text>
          </View>

          <View style={styles.methodSection}>
            <ChoiceButton
              glyph="+"
              title={t('accounts.add.create.title')}
              subtitle={t('accounts.add.create.subtitle')}
              primary
              onPress={() => chooseMethod('generate-mnemonic')}
            />
            <ChoiceButton
              glyph="↘"
              title={t('accounts.add.importMnemonic.title')}
              subtitle={t('accounts.add.importMnemonic.subtitle')}
              onPress={() => chooseMethod('import-mnemonic')}
            />
            <ChoiceButton
              glyph="K"
              title={t('accounts.add.importSecret.title')}
              subtitle={t('accounts.add.importSecret.subtitle')}
              onPress={() => chooseMethod('import-secret')}
            />
            <ChoiceButton
              glyph="◎"
              title={t('accounts.add.watchOnly.title')}
              subtitle={t('accounts.add.watchOnly.subtitle')}
              onPress={() => chooseMethod('watch-only')}
            />
          </View>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <FlowShell title={methodTitle(method, t)} onBack={returnToMethodSelection}>
      <View style={styles.formContent}>
        <Text style={styles.formIntro}>{methodDescription(method, t)}</Text>
        <Field label={t('accounts.add.label')} value={label} onChangeText={setLabel} placeholder={t('onboarding.primaryAccount')} />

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
              value={mnemonicIndex}
              onChangeText={setMnemonicIndex}
              editable={!busy}
              keyboardType="number-pad"
              placeholder="0"
            />
            <Field
              label={t('accounts.add.import.mnemonicLanguage')}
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
          label={submitLabel(method)}
          onPress={() => void submit()}
          disabled={busy || (method !== 'watch-only' && !passphraseReady)}
        />
        {busy ? <ActivityIndicator color={theme.colors.actionPrimary} style={styles.busy} /> : null}
      </View>
    </FlowShell>
  );
}

function FlowShell({
  title,
  onBack,
  children,
}: React.PropsWithChildren<Readonly<{ title: string; onBack?: () => void }>>) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={title} backLabel={t('common.back')} onBack={onBack} />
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

function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { label, multiline, ...inputProps } = props;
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
    </View>
  );
}

function SensitiveField({ label, inputRef, multiline, ...props }: SensitiveTextInputProps & {
  label: string;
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
  glyph: string;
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
        props.primary ? styles.choicePrimary : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <View style={[styles.choiceIcon, props.primary ? styles.choiceIconPrimary : undefined]}>
        <Text
          allowFontScaling={false}
          style={[styles.choiceGlyph, props.primary ? styles.choiceGlyphPrimary : undefined]}
        >
          {props.glyph}
        </Text>
      </View>
      <View style={styles.choiceText}>
        <Text style={[styles.choiceTitle, props.primary ? styles.choiceTitlePrimary : undefined]}>{props.title}</Text>
        <Text style={[styles.choiceSubtitle, props.primary ? styles.choiceSubtitlePrimary : undefined]}>
          {props.subtitle}
        </Text>
      </View>
      <Text style={[styles.choiceChevron, props.primary ? styles.choiceChevronPrimary : undefined]}>›</Text>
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
  const normalized = value.trim();
  const index = Number(normalized);
  // SEP-5 uses the non-hardened integer range as input to its hardened path.
  if (!/^\d+$/u.test(normalized) || !Number.isSafeInteger(index) || index > 0x7fff_ffff) {
    throw new Error('invalid-derivation-index');
  }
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
    introPanel: {
      minHeight: 235,
      overflow: 'hidden',
      justifyContent: 'flex-end',
      marginHorizontal: 16,
      borderRadius: 14,
      backgroundColor: theme.colors.surfaceStrong,
      padding: 22,
    },
    decorCircleLarge: {
      position: 'absolute',
      width: 220,
      height: 220,
      borderRadius: 110,
      right: -70,
      top: -75,
      borderWidth: 38,
      borderColor: theme.colors.actionPrimaryOutline,
    },
    decorCircleSmall: {
      position: 'absolute',
      width: 105,
      height: 105,
      borderRadius: 53,
      left: -22,
      top: 26,
      backgroundColor: theme.colors.actionPrimaryDecoration,
    },
    introEyebrow: {
      color: theme.colors.onSurfaceStrong,
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '800',
      letterSpacing: 1,
    },
    introTitle: {
      color: theme.colors.onSurfaceStrong,
      fontSize: 30,
      lineHeight: 36,
      fontWeight: '800',
      letterSpacing: -0.6,
      marginTop: 8,
    },
    introBody: { color: theme.colors.onSurfaceStrongMuted, fontSize: 15, lineHeight: 22, marginTop: 8, maxWidth: 320 },
    methodSection: { paddingHorizontal: 16, paddingTop: 16, gap: 10 },
    choice: {
      minHeight: 70,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 11,
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: 13,
      paddingVertical: 10,
    },
    choicePrimary: { backgroundColor: theme.colors.actionPrimary },
    choiceIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surface,
      marginRight: 12,
    },
    choiceIconPrimary: { backgroundColor: theme.colors.onActionPrimarySubtle },
    choiceGlyph: { color: theme.colors.secondary, fontSize: 20, lineHeight: 23, fontWeight: '800' },
    choiceGlyphPrimary: { color: theme.colors.onActionPrimary },
    choiceText: { flex: 1, paddingRight: 8 },
    choiceTitle: { color: theme.colors.textPrimary, fontSize: 15, lineHeight: 19, fontWeight: '800' },
    choiceTitlePrimary: { color: theme.colors.onActionPrimary },
    choiceSubtitle: { color: theme.colors.textSecondary, fontSize: 11, lineHeight: 15, marginTop: 3 },
    choiceSubtitlePrimary: { color: theme.colors.onActionPrimary },
    choiceChevron: { color: theme.colors.textTertiary, fontSize: 25, lineHeight: 28 },
    choiceChevronPrimary: { color: theme.colors.onActionPrimary },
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
      minHeight: 48,
      borderRadius: 10,
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: 14,
      paddingVertical: 11,
      color: theme.colors.textPrimary,
      fontSize: 15,
      borderWidth: 1,
      borderColor: 'transparent',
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
      minHeight: 50,
      borderRadius: 9,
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
    backupHero: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 34, paddingBottom: 22 },
    shieldMark: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimaryDecoration,
      marginBottom: 18,
    },
    shieldGlyph: { color: theme.colors.actionPrimaryPressed, fontSize: 30, lineHeight: 34, fontWeight: '800' },
    heroTitle: {
      color: theme.colors.textPrimary,
      fontSize: 24,
      lineHeight: 30,
      fontWeight: '800',
      textAlign: 'center',
    },
    heroBody: { color: theme.colors.textSecondary, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 8 },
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
