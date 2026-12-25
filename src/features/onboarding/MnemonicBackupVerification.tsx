import { AppIcon } from '@ui/components/AppIcon';
import { NativeButton } from '@ui/components/NativeButton';
import { SkeletonBlock } from '@ui/components/SkeletonBlock/SkeletonBlock';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useBackupCaptureProtection } from './backupCaptureProtection';

import { useLocalization } from '../../locale';
import { useAppTheme, useThemedStyles } from '../../ui/theme';
import {
  beginMnemonicBackupVerification,
  evaluateMnemonicBackupVerification,
  MNEMONIC_BACKUP_PRESENTATION,
  returnToMnemonicBackupPresentation,
  updateMnemonicBackupAnswer,
  type MnemonicBackupVerificationState,
} from './mnemonicBackupVerificationState';
import { createStyles } from './styles';
import { createAccountBackupStyles } from './accountBackupStyles';
import { SensitiveTextInput, type SensitiveTextInputHandle } from './SensitiveTextInput';

type Props = Readonly<{
  appearance?: 'account';
  disabled?: boolean;
  beforePhrase?: React.ReactNode;
  loadingWordCount?: number;
  largeWordGlyphs?: boolean;
  onVerified: () => void | Promise<void>;
  onCaptureUnavailable?: () => void;
  onVerifyLater?: () => void;
  onPhrasePhaseChange?: (showPhrase: boolean) => void;
}>;

export type MnemonicBackupVerificationHandle = Readonly<{
  load: (mnemonic: string) => void;
  clear: (updateUi?: boolean) => void;
}>;

export const MnemonicBackupVerification = forwardRef<MnemonicBackupVerificationHandle, Props>(
function MnemonicBackupVerification({
  appearance, disabled = false, beforePhrase, loadingWordCount, largeWordGlyphs, onVerified, onCaptureUnavailable, onVerifyLater, onPhrasePhaseChange,
}, ref) {
  const theme = useAppTheme();
  const startRecoveryCaptureProtection = useBackupCaptureProtection();
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const accountStyles = useThemedStyles(createAccountBackupStyles);
  const accountAppearance = appearance === 'account';
  const phrase = useRef('');
  const capture = useRef<ReturnType<NonNullable<typeof startRecoveryCaptureProtection>> | undefined>(undefined);
  const [captureError, setCaptureError] = useState(false);
  type WordInput = React.ElementRef<typeof TextInput>;
  const outputs = useRef<Array<WordInput | null>>([]);
  const outputRefs = useRef<{ revision: number; refs: Array<React.RefCallback<WordInput>> }>({ revision: -1, refs: [] });
  const answers = useRef<Array<SensitiveTextInputHandle | null>>([]);
  const epoch = useRef(0);
  const completingNow = useRef(false);
  const live = useRef(true);
  const [revision, setRevision] = useState(0);
  const [wordCount, setWordCount] = useState(0);
  const [state, setState] = useState<MnemonicBackupVerificationState>(MNEMONIC_BACKUP_PRESENTATION);
  const [completing, setCompleting] = useState(false);
  const blocked = disabled || completing;

  const clearAnswers = useCallback(() => {
    answers.current.forEach(input => input?.clear(false));
  }, []);

  const clear = useCallback((updateUi = true) => {
    epoch.current += 1;
    phrase.current = '';
    outputs.current.forEach(input => input?.clear());
    outputs.current = [];
    clearAnswers();
    completingNow.current = false;
    const lease = capture.current;
    capture.current = undefined;
    // Clear native word and answer fields before releasing the shield. The
    // Android module keeps FLAG_SECURE through the following two frames.
    lease?.release();
    if (updateUi && live.current) {
      setCaptureError(false);
      setRevision(epoch.current);
      setWordCount(0);
      setState(MNEMONIC_BACKUP_PRESENTATION);
      setCompleting(false);
      onPhrasePhaseChange?.(true);
    }
  }, [clearAnswers, onPhrasePhaseChange]);

  const captureUnavailable = useCallback(() => {
    clear();
    setCaptureError(true);
    onCaptureUnavailable?.();
  }, [clear, onCaptureUnavailable]);

  useImperativeHandle(ref, () => ({
    load(mnemonic) {
      clear();
      if (!live.current || !mnemonic.trim()) return;
      const owner = epoch.current;
      const display = () => {
        if (!live.current || epoch.current !== owner) return;
        phrase.current = mnemonic;
        setWordCount(mnemonic.trim().split(/\s+/u).length);
      };
      // iOS cannot prevent still screenshots; keep the existing platform
      // behavior. Android requires an acknowledged page-owned secure window
      // before mounting any native recovery-word fields.
      if (Platform.OS !== 'android') {
        display();
        return;
      }
      const unavailable = () => {
        if (!live.current || epoch.current !== owner) return;
        captureUnavailable();
      };
      if (!startRecoveryCaptureProtection) { unavailable(); return; }
      try {
        const lease = startRecoveryCaptureProtection(unavailable);
        capture.current = lease;
        void (async () => {
          const ready = await lease.ready;
          if (capture.current !== lease || epoch.current !== owner || !live.current) return;
          const protectedNow = ready && await lease.canShow();
          if (capture.current !== lease || epoch.current !== owner || !live.current) return;
          if (!protectedNow) unavailable();
          else display();
        })().catch(unavailable);
      } catch {
        unavailable();
      }
    },
    clear,
  }), [clear, captureUnavailable, startRecoveryCaptureProtection]);

  useEffect(() => {
    live.current = true;
    const subscription = Platform.OS === 'android'
      ? AppState.addEventListener('change', next => {
          if (next !== 'active') clear();
        })
      : undefined;
    return () => {
      live.current = false;
      clear(false);
      subscription?.remove();
    };
  }, [clear]);

  function beginVerification() {
    if (revision !== epoch.current || blocked || completingNow.current || !phrase.current) return;
    outputs.current.forEach(input => input?.clear());
    clearAnswers();
    setState(beginMnemonicBackupVerification(wordCount));
    onPhrasePhaseChange?.(false);
  }

  function showPhraseAgain() {
    if (revision !== epoch.current || blocked || completingNow.current || !phrase.current) return;
    const owner = epoch.current;
    const display = () => {
      if (!live.current || epoch.current !== owner || !phrase.current) return;
      clearAnswers();
      setState(returnToMnemonicBackupPresentation());
      onPhrasePhaseChange?.(true);
    };
    if (Platform.OS !== 'android') { display(); return; }
    const lease = capture.current;
    void (async () => {
      const protectedNow = await lease?.canShow();
      if (!live.current || epoch.current !== owner || capture.current !== lease) return;
      if (!protectedNow) {
        captureUnavailable();
      } else display();
    })();
  }

  function changeAnswer(answerIndex: number, value: string) {
    if (revision !== epoch.current || completingNow.current) return;
    setState(current => updateMnemonicBackupAnswer(current, answerIndex, value.trim().length > 0));
  }

  async function submitVerification() {
    if (revision !== epoch.current || blocked || completingNow.current || !phrase.current) return;

    const evaluation = evaluateMnemonicBackupVerification(
      phrase.current,
      state,
      answers.current.map(input => input?.read() ?? ''),
    );
    setState(evaluation.state);
    if (!evaluation.verified) return;

    // A mismatch preserves the fields for correction. Success releases both
    // the answers and the full phrase before asynchronous completion begins.
    clearAnswers();
    phrase.current = '';
    outputs.current.forEach(input => input?.clear());
    setWordCount(0);
    setState(MNEMONIC_BACKUP_PRESENTATION);
    completingNow.current = true;
    const owner = epoch.current;
    setCompleting(true);
    try {
      await onVerified();
    } finally {
      if (live.current && epoch.current === owner) {
        completingNow.current = false;
        setCompleting(false);
      }
    }
  }

  function wordRef(index: number): React.RefCallback<WordInput> {
    if (outputRefs.current.revision !== revision) outputRefs.current = { revision, refs: [] };
    const refs = outputRefs.current.refs;
    if (!refs[index]) {
      let owned: WordInput | null = null;
      refs[index] = input => {
        if (!input) {
          // An old ref may detach after a replacement field has attached at
          // the same position. Only clear the native field this ref owned.
          if (outputs.current[index] === owned) outputs.current[index] = null;
          owned?.clear();
          owned = null;
        } else if (revision === epoch.current && phrase.current) {
          if (owned && owned !== input) owned.clear();
          owned = input;
          outputs.current[index] = input;
          input.setNativeProps({ text: phrase.current.trim().split(/\s+/u)[index] ?? '' });
        }
      };
    }
    return refs[index];
  }

  if (state.kind === 'phrase') {
    const loading = loadingWordCount !== undefined;
    const actionsDisabled = blocked || loading || wordCount === 0;
    return (
      <View style={styles.phraseContainer}>
        {wordCount > 0 || loading ? (
          <View style={[styles.captureWarning, accountAppearance && accountStyles.inset]}>
            <AppIcon name="cameraOff" size={18} color={theme.colors.textPrimary} />
            <View style={styles.captureCopy}>
              <Text style={styles.captureWarningText}>{t('backup.verify.captureWarning')}</Text>
              <Text style={styles.captureHint}>{t('backup.verify.presentationHint')}</Text>
            </View>
          </View>
        ) : null}
        {beforePhrase}
        {captureError ? <Text accessibilityRole="alert" style={styles.captureWarningText}>{t('recovery.capture.unavailable')}</Text> : null}
        <View
          accessible={loading ? true : undefined}
          accessibilityLabel={loading ? t('common.loading') : undefined}
          accessibilityRole={loading ? 'progressbar' : undefined}
          accessibilityState={loading ? { busy: true } : undefined}
          style={[styles.recoveryBox, !loading && accountStyles.phraseCard]}
        >
          {loading ? Array.from({ length: loadingWordCount }, (_, index) => (
            <View key={index} style={styles.recoveryWord} importantForAccessibility="no-hide-descendants">
              <SkeletonBlock style={styles.recoveryPlaceholder} />
            </View>
          )) : Array.from({ length: wordCount }, (_, index) => (
            <View key={`word-${revision}:${index}`} style={styles.recoveryWord}>
              <Text style={styles.recoveryNumber}>{index + 1}</Text>
              <TextInput
                ref={wordRef(index)}
                accessibilityLabel={t('backup.verify.wordAccessibilityLabel', { position: index + 1 })}
                defaultValue=""
                editable={false}
                caretHidden
                showSoftInputOnFocus={false}
                autoComplete="off"
                importantForAutofill="no"
                textContentType="none"
                autoCorrect={false}
                selectionColor={theme.colors.actionPrimary}
                style={[styles.recoveryText, largeWordGlyphs && styles.recoveryTextCjk, nativeStyles.word]}
              />
            </View>
          ))}
        </View>
        <View style={[styles.actionBlock, accountAppearance && accountStyles.inset]}>
          <NativeButton
            appearance="interface-flow"
            size="lg"
            variant="primary"
            disabled={actionsDisabled}
            label={t('backup.verify.start')}
            onPress={beginVerification}
          />
          {onVerifyLater ? (
            <>
              {wordCount > 0 && !loading ? <Text style={styles.guidance}>{t('accounts.backup.useWarning')}</Text> : null}
              <NativeButton
                appearance="interface-flow"
                size="lg"
                variant="secondary"
                disabled={actionsDisabled}
                label={t('accounts.backup.later')}
                onPress={onVerifyLater}
              />
            </>
          ) : null}
        </View>
      </View>
    );
  }

  const answersReady = state.answersPresent.every(Boolean);

  const challenge = (
    <>
      <View style={[styles.challengeHeader, accountAppearance && accountStyles.noInset]}>
        <Text accessibilityRole={accountAppearance ? 'header' : undefined} style={styles.challengeTitle}>
          {t('backup.verify.title')}
        </Text>
        <Text style={styles.challengeBody}>{t('backup.verify.body')}</Text>
      </View>
      <View style={[styles.challengeFields, accountAppearance && accountStyles.noInset]}>
        {state.positions.map((position, answerIndex) => (
          <View key={position} style={styles.field}>
            <Text style={[styles.fieldLabel, accountAppearance && accountStyles.formLabel]}>
              {t('backup.verify.wordLabel', { position: position + 1 })}
            </Text>
            <SensitiveTextInput
              ref={input => { answers.current[answerIndex] = input; }}
              accessibilityLabel={t('backup.verify.wordAccessibilityLabel', {
                position: position + 1,
              })}
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect={false}
              editable={!blocked}
              importantForAutofill="no"
              onTextChange={value => changeAnswer(answerIndex, value)}
              placeholder={t('backup.verify.wordPlaceholder')}
              placeholderTextColor={theme.colors.textTertiary}
              selectionColor={theme.colors.actionPrimary}
              spellCheck={false}
              style={[styles.input, accountAppearance && accountStyles.formInput]}
            />
          </View>
        ))}
      </View>
    </>
  );

  return (
    <View style={styles.container}>
      {accountAppearance ? (
        <View style={[accountStyles.inset, accountStyles.card]}>{challenge}</View>
      ) : challenge}

      {state.mismatch ? (
        <Text
          accessibilityLiveRegion="assertive"
          accessibilityRole="alert"
          style={[styles.mismatch, accountAppearance && accountStyles.inset]}
        >
          {t('backup.verify.mismatch')}
        </Text>
      ) : null}

      <View style={[styles.actions, accountAppearance && accountStyles.inset]}>
        <Pressable
          accessibilityRole="button"
          disabled={blocked}
          onPress={showPhraseAgain}
          style={({ pressed }) => [
            styles.secondaryButton,
            accountAppearance && accountStyles.action,
            blocked ? styles.disabled : undefined,
            pressed ? styles.pressed : undefined,
          ]}
        >
          <Text style={styles.secondaryText}>{t('backup.verify.showPhrase')}</Text>
        </Pressable>
        <PrimaryAction
          appearance={appearance}
          busy={completing}
          disabled={blocked || !answersReady}
          label={t('backup.verify.submit')}
          onPress={submitVerification}
        />
      </View>
    </View>
  );
});

const nativeStyles = StyleSheet.create({ word: { padding: 0 } });

function PrimaryAction({
  appearance,
  label,
  onPress,
  disabled,
  busy = false,
}: Readonly<{
  appearance?: 'account';
  label: string;
  onPress: () => void;
  disabled: boolean;
  busy?: boolean;
}>) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const accountStyles = useThemedStyles(createAccountBackupStyles);

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        appearance === 'account' && accountStyles.action,
        disabled || busy ? styles.disabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={theme.colors.onActionPrimary} />
      ) : (
        <Text style={styles.primaryText}>{label}</Text>
      )}
    </Pressable>
  );
}
