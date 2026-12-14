import { AppBrandMark } from '@ui/components/AppBrandMark';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { useAppTheme } from '@ui/theme';
import { lockGlass } from '@ui/theme/lockGlass';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StatusBar, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalization } from '../../../locale';
import { createLockColors, lockStyles as styles } from './styles';

type Props = Readonly<{
  backdrop?: React.ReactElement;
  claimAutomaticUnlock: () => boolean;
  unlock: (passphrase: string) => Promise<void>;
  cancel: () => void;
  canUseBiometrics: () => Promise<boolean>;
  unlockWithBiometrics: (reason: string, cancelLabel: string) => Promise<void>;
}>;

export function SessionUnlockScreen({
  backdrop,
  claimAutomaticUnlock,
  unlock,
  cancel,
  canUseBiometrics,
  unlockWithBiometrics,
}: Props) {
  const { t } = useLocalization();
  const { statusBarContent } = useAppTheme();
  const dark = statusBarContent === 'light';
  const palette = dark ? lockGlass.dark : lockGlass.light;
  const colors = useMemo(() => createLockColors(palette), [palette]);
  const inputRef = useRef<PassphraseInputHandle>(null);
  const live = useRef(true);
  const flight = useRef(false);
  const biometricsLocked = useRef(false);
  const passwordOpened = useRef(false);
  const [busy, setBusy] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [hasValue, setHasValue] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      passwordOpened.current = false;
      // The shared passphrase field clears its buffer on unmount.
      cancel();
    };
  }, [cancel]);

  const showPassphrase = useCallback(() => {
    inputRef.current?.clear();
    setHasValue(false);
    setFailed(false);
    passwordOpened.current = true;
    setPasswordVisible(true);
  }, []);

  function closePassphrase() {
    passwordOpened.current = false;
    inputRef.current?.clear();
    setHasValue(false);
    setFailed(false);
    setPasswordVisible(false);
    if (flight.current) cancel();
  }

  const requestUnlock = useCallback(async () => {
    if (!live.current || AppState.currentState !== 'active' || flight.current || passwordOpened.current)
      return;
    flight.current = true;
    setBusy(true);
    try {
      const available = !biometricsLocked.current && await canUseBiometrics().catch(() => false);
      if (!live.current || AppState.currentState !== 'active') return;
      if (!available) {
        showPassphrase();
        return;
      }
      await unlockWithBiometrics(t('session.biometricReason'), t('session.usePassphrase'));
    } catch {
      // This SDK reports a single false for cancellation and failure. Stay
      // locked and let the next explicit Unlock open the existing password sheet.
      biometricsLocked.current = true;
    } finally {
      flight.current = false;
      if (live.current) setBusy(false);
    }
  }, [canUseBiometrics, showPassphrase, t, unlockWithBiometrics]);

  useEffect(() => {
    let frame: number | undefined;
    const schedule = () => {
      if (AppState.currentState !== 'active' || frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (live.current && AppState.currentState === 'active' && claimAutomaticUnlock()) requestUnlock();
      });
    };
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') schedule();
    });
    schedule();
    return () => {
      subscription.remove();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [claimAutomaticUnlock, requestUnlock]);

  async function submitPassphrase() {
    if (!live.current || flight.current || !passwordOpened.current) return;
    const value = inputRef.current?.consume();
    if (!value) return;
    flight.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await unlock(value);
    } catch {
      if (live.current) setFailed(true);
    } finally {
      flight.current = false;
      if (live.current) setBusy(false);
    }
  }

  return (
    <View style={[styles.root, colors.background]}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      {backdrop ? (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.backdrop}>
          {backdrop}
          <View style={[styles.backdrop, colors.veil]} />
        </View>
      ) : null}
      <SafeAreaView
        edges={{ top: 'maximum', bottom: 'maximum', left: 'additive', right: 'additive' }}
        style={styles.rootContent}
      >
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <AppBrandMark variant="lock" size={86} />
            <Text accessibilityRole="header" style={[styles.title, colors.primary]}>Fresnica</Text>
            <Text style={[styles.subtitle, colors.subtitle]}>{t('session.lockSubtitle')}</Text>
          </View>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy, disabled: busy }}
              disabled={busy}
              onPress={() => {
                if (AppState.currentState !== 'active') return;
                claimAutomaticUnlock();
                requestUnlock();
              }}
              style={({ pressed }) => [styles.action, (pressed || busy) && styles.actionFeedback]}
            >
              {busy && !passwordVisible ? <ActivityIndicator accessible={false} color={palette.text} /> : null}
              <Text style={[styles.actionLabel, colors.primary]}>{t(busy && !passwordVisible ? 'session.unlocking' : 'session.unlock')}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
      <PassphrasePrompt
        title={t('session.usePassphrase')}
        label={t('session.passphrase')}
        hint={t('session.biometricReason')}
        cancelLabel={t('common.cancel')}
        visible={passwordVisible}
        busy={busy}
        confirmLabel={t('session.unlock')}
        busyLabel={t('session.unlocking')}
        inputRef={inputRef}
        hasValue={hasValue}
        error={failed ? t('session.failed') : undefined}
        onPresenceChange={setHasValue}
        onConfirm={submitPassphrase}
        onCancel={closePassphrase}
        onExpire={closePassphrase}
      />
    </View>
  );
}
