import { AppBrandMark } from '@ui/components/AppBrandMark';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { useAppTheme } from '@ui/theme';
import { lockGlass } from '@ui/theme/lockGlass';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StatusBar, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const insets = useSafeAreaInsets();
  const { statusBarContent } = useAppTheme();
  const dark = statusBarContent === 'light';
  const palette = dark ? lockGlass.dark : lockGlass.light;
  const colors = useMemo(() => createLockColors(palette), [palette]);
  const inputRef = useRef<PassphraseInputHandle>(null);
  const live = useRef(true);
  const flight = useRef(false);
  const biometricsLocked = useRef(false);
  const awaitingForeground = useRef(false);
  const passwordOpened = useRef(false);
  const [busy, setBusy] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [hasValue, setHasValue] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    live.current = true;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') awaitingForeground.current = false;
      if (state !== 'active' || !awaitingForeground.current || !live.current) return;
      awaitingForeground.current = false;
      passwordOpened.current = true;
      setPasswordVisible(true);
    });
    return () => {
      subscription.remove();
      live.current = false;
      awaitingForeground.current = false;
      passwordOpened.current = false;
      // The shared passphrase field clears its buffer on unmount.
      cancel();
    };
  }, [cancel]);

  const showPassphrase = useCallback(() => {
    inputRef.current?.clear();
    setHasValue(false);
    setFailed(false);
    // iOS can finish the native dialog while its window still reports inactive.
    if (AppState.currentState === 'inactive') awaitingForeground.current = true;
    else if (AppState.currentState !== 'background') {
      passwordOpened.current = true;
      setPasswordVisible(true);
    }
  }, []);

  function closePassphrase() {
    passwordOpened.current = false;
    awaitingForeground.current = false;
    inputRef.current?.clear();
    setHasValue(false);
    setFailed(false);
    setPasswordVisible(false);
    if (flight.current) cancel();
  }

  const requestUnlock = useCallback(async () => {
    if (!live.current || AppState.currentState !== 'active' || flight.current || passwordOpened.current || awaitingForeground.current)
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
      await unlockWithBiometrics(t('session.biometricReason'), t('common.cancel'));
    } catch (error) {
      if (!live.current) return;
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      biometricsLocked.current = code === 'session-auth-lockout';
      if (biometricsLocked.current || code === 'session-auth-biometry-unavailable') showPassphrase();
      // Dismissal or an unclassified failure does not permit fallback, including
      // when an older binary returns only false. Unlock retries biometrics.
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
      {/* Android can tint a focused ScrollView. Let its viewport fill the
          window and inset only the content, so that tint cannot form a panel. */}
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(28, insets.top),
            paddingBottom: Math.max(64, insets.bottom),
            paddingLeft: 24 + insets.left,
            paddingRight: 24 + insets.right,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <AppBrandMark variant="actions" size={86} />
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
      <PassphrasePrompt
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
