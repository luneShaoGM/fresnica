import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';

import {
  getSystemAuthStatus,
  type ApplicationSecurityDependencies,
} from '../../capabilities/application-security/systemAuth';
import { isIncorrectPassphrase, projectFeatureError } from '../featureError';
import { useLocalization } from '../../locale';
import { useThemedStyles, type AppTheme } from '../../ui/theme';
import { createAccountBackupStyles } from './accountBackupStyles';
import { PendingMnemonicDraftExit } from './PendingMnemonicDraftExit';
import type { PendingMnemonicDraft } from '@capabilities/account/pendingMnemonicDraft';
import { MnemonicBackupVerification, type MnemonicBackupVerificationHandle } from './MnemonicBackupVerification';
import { useSensitiveFlowLifetime, type SensitiveFlowRequest } from './useSensitiveFlowLifetime';
import {
  completeMnemonicBackup,
  recoverPendingMnemonicBackup,
  type PendingBackupFlowDependencies,
} from './onboardingBootstrap';

type Props = Readonly<{
  dependencies: PendingBackupFlowDependencies;
  signerId: string;
  appearance?: 'account';
  promptOnEntry?: boolean;
  draft?: PendingMnemonicDraft;
  onBack?: () => void;
  onDiscarded?: () => void;
  securityDependencies?: ApplicationSecurityDependencies;
  disabled?: boolean;
  completionError?: string;
  onComplete: () => void | Promise<void>;
}>;

export function PendingMnemonicBackupScreen({
  dependencies,
  signerId,
  appearance,
  promptOnEntry = false,
  draft,
  onBack,
  onDiscarded,
  securityDependencies,
  disabled = false,
  completionError,
  onComplete,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const accountStyles = useThemedStyles(createAccountBackupStyles);
  const accountAppearance = appearance === 'account';
  const passphraseInput = useRef<PassphraseInputHandle>(null);
  const verifier = useRef<MnemonicBackupVerificationHandle>(null);
  const verifiedSigner = useRef<{ publicKey: string; envelopeJson: string } | undefined>(undefined);
  const pendingPhrase = useRef<{ mnemonic: string; owner: SensitiveFlowRequest } | undefined>(undefined);
  const [present, setPresent] = useState(false);
  const { ticket, open, clear: clearPrompt, owns: ownsPrompt } = useReviewAuthorization(passphraseInput, setPresent);
  const [exitVisible, setExitVisible] = useState(false);
  const [backupVisible, setBackupVisible] = useState(false);
  const [error, setError] = useState<string>();
  const [completionErrorDismissed, setCompletionErrorDismissed] = useState(false);
  const [systemAuthRepairRequired, setSystemAuthRepairRequired] = useState(false);
  const lifetime = useSensitiveFlowLifetime(clearOwnedMaterial, () => undefined, dependencies, signerId);
  const { owns, active: isFlowActive, retire: retireFlow } = lifetime;
  const busy = lifetime.busy || disabled;
  const visibleError = error ?? (completionErrorDismissed ? undefined : completionError);
  const attachVerifier = useCallback((input: MnemonicBackupVerificationHandle | null) => {
    verifier.current = input;
    if (!input) return;
    const pending = pendingPhrase.current;
    pendingPhrase.current = undefined;
    if (pending && owns(pending.owner)) input.load(pending.mnemonic);
  }, [owns]);

  const onCaptureUnavailable = useCallback(() => {
    pendingPhrase.current = undefined;
    verifiedSigner.current = undefined;
    setBackupVisible(false);
    setError(t('recovery.capture.unavailable'));
  }, [t]);

  function clearOwnedMaterial(updateUi: boolean) {
    if (updateUi) clearPrompt();
    else passphraseInput.current?.clear();
    pendingPhrase.current = undefined;
    verifiedSigner.current = undefined;
    verifier.current?.clear(updateUi);
    if (updateUi) {
      setExitVisible(false);
      setBackupVisible(false);
      setError(undefined);
      setCompletionErrorDismissed(true);
    }
  }

  useEffect(() => {
    if (!securityDependencies) return;
    let mounted = true;
    getSystemAuthStatus(securityDependencies)
      .then(status => {
        if (mounted) {
          setSystemAuthRepairRequired(
            status.domainInitialized && status.enrolledSignerCount < status.protectedSignerCount,
          );
        }
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [securityDependencies]);

  const entryRequested = useRef(false);
  useEffect(() => {
    if (!promptOnEntry || entryRequested.current || busy || !isFlowActive()) return;
    entryRequested.current = true;
    open();
  }, [busy, isFlowActive, open, promptOnEntry]);

  const canOfferExit = !!draft && !!onDiscarded && !!dependencies.readInactivePendingMnemonicDraft;
  const goBack = useCallback(() => {
    if (busy || !isFlowActive()) return;
    if (ownsPrompt(ticket)) {
      setError(undefined);
      clearPrompt();
      if (!promptOnEntry) return;
    }
    if (onBack) {
      retireFlow();
      onBack();
    } else if (canOfferExit) {
      setExitVisible(true);
    }
  }, [busy, canOfferExit, clearPrompt, isFlowActive, onBack, ownsPrompt, promptOnEntry, retireFlow, ticket]);
  useEffect(() => {
    if (!onBack && !canOfferExit) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isFlowActive()) return false;
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [canOfferExit, goBack, isFlowActive, onBack]);

  function dismissPrompt() {
    if (ownsPrompt(ticket)) goBack();
  }

  function requestReveal() {
    if (busy || backupVisible || !isFlowActive()) return;
    setError(undefined);
    open();
  }

  async function recover() {
    if (disabled || !present || !ownsPrompt(ticket)) return;
    const owner = lifetime.begin();
    if (!owner) return;
    const appPassphrase = passphraseInput.current?.consume() ?? '';
    setError(undefined);
    setCompletionErrorDismissed(true);
    try {
      if (!appPassphrase) return;
      const signer = dependencies.repository.getSigner(signerId);
      const recovered = await recoverPendingMnemonicBackup(dependencies, signerId, appPassphrase);
      if (lifetime.isCurrent(owner) && ownsPrompt(ticket) && signer?.envelopeJson) {
        verifiedSigner.current = { publicKey: signer.publicKey, envelopeJson: signer.envelopeJson };
        pendingPhrase.current = { mnemonic: recovered.mnemonic, owner };
        clearPrompt();
        setBackupVisible(true);
      }
    } catch (caught) {
      if (lifetime.isCurrent(owner) && ownsPrompt(ticket)) {
        setError(t(isIncorrectPassphrase(caught) ? 'passphrase.prompt.incorrect' : 'recovery.error'));
      }
    } finally {
      lifetime.finish(owner);
    }
  }

  async function confirm() {
    if (disabled || !verifiedSigner.current) return;
    const owner = lifetime.begin();
    if (!owner) return;
    const expected = verifiedSigner.current;
    verifiedSigner.current = undefined;
    pendingPhrase.current = undefined;
    verifier.current?.clear();
    setBackupVisible(false);
    setError(undefined);
    try {
      const current = dependencies.repository.getSigner(signerId);
      if (!expected || current?.publicKey !== expected.publicKey || current.envelopeJson !== expected.envelopeJson)
        throw new Error('pending-mnemonic-backup-not-found');
      await completeMnemonicBackup(dependencies, signerId, onComplete);
      if (lifetime.isCurrent(owner)) {
        verifier.current?.clear();
        setBackupVisible(false);
      }
    } catch (caught) {
      if (lifetime.isCurrent(owner)) setError(readableError(caught));
    } finally {
      lifetime.finish(owner);
    }
  }

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        compact
        title={t(backupVisible ? 'accounts.add.backup.title' : 'onboarding.finishBackup')}
        backLabel={t('common.back')}
        onBack={onBack || canOfferExit ? goBack : undefined}
        backDisabled={busy}
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {!backupVisible && ticket === undefined ? <Text style={[styles.body, accountAppearance && accountStyles.inset]}>
          {t('onboarding.resumeBackup')}
        </Text> : null}

        {backupVisible ? (
          <MnemonicBackupVerification ref={attachVerifier} appearance={appearance} disabled={busy} onVerified={confirm}
            onCaptureUnavailable={onCaptureUnavailable} />
        ) : null}

        {systemAuthRepairRequired ? (
          <View style={[styles.noticeBox, accountAppearance && accountStyles.inset]}>
            <Text style={styles.noticeText}>{t('accounts.add.systemAuthRepair')}</Text>
          </View>
        ) : null}

        {visibleError && ticket === undefined ? (
          <View style={[styles.errorBox, accountAppearance && accountStyles.inset]}>
            <Text style={styles.error}>{visibleError}</Text>
          </View>
        ) : null}
        {backupVisible || ticket !== undefined ? null : (
          <View style={[styles.footer, accountAppearance && accountStyles.inset]}>
            <NativeButton
              appearance="interface-flow"
              size="lg"
              variant="primary"
              label={t('onboarding.revealPhrase')}
              disabled={busy}
              loading={busy}
              onPress={requestReveal}
            />
          </View>
        )}
        {draft && canOfferExit ? (
          <PendingMnemonicDraftExit
            dependencies={dependencies}
            draft={draft}
            disabled={busy}
            optionsVisible={exitVisible}
            onCloseOptions={() => setExitVisible(false)}
            onDiscarded={onDiscarded ? () => { lifetime.retire(); onDiscarded(); } : undefined}
          />
        ) : null}
      </ScrollView>
      <PassphrasePrompt
        verification
        description={t('onboarding.resumeBackup')}
        visible={ticket !== undefined}
        busy={busy}
        inputRef={passphraseInput}
        hasValue={present}
        error={error}
        onPresenceChange={setPresent}
        onConfirm={recover}
        onCancel={dismissPrompt}
        onExpire={dismissPrompt}
      />
    </Screen>
  );
}

function readableError(error: unknown): string {
  return projectFeatureError(error, { fallbackMessage: 'Unable to continue.' }).message;
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    scroll: { flexGrow: 1, paddingTop: 12, paddingBottom: 24 },
    body: {
      marginHorizontal: theme.spacing.md,
      color: theme.colors.textSecondary,
      fontSize: 14,
      lineHeight: 21,
      textAlign: 'center',
    },
    noticeBox: {
      marginHorizontal: 20,
      marginTop: 14,
      borderRadius: 9,
      backgroundColor: theme.colors.surfaceMuted,
      padding: 11,
    },
    noticeText: { color: theme.colors.textSecondary, fontSize: 12, lineHeight: 18, fontWeight: '600' },
    errorBox: {
      marginHorizontal: 20,
      marginTop: 14,
      borderRadius: 9,
      backgroundColor: theme.colors.negativeMuted,
      padding: 11,
    },
    error: { color: theme.colors.negativeStrong, fontSize: 12, lineHeight: 18, fontWeight: '600' },
    footer: { marginHorizontal: theme.spacing.md, marginTop: 16 },
  });
}
