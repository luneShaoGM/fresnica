import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, ScrollView, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from '@ui/components/AppIcon';
import { AppSwitch } from '@ui/components/AppSwitch';
import { BottomSheet, Button, ListRow } from '@ui/components';
import { SelectField } from '@ui/components/SelectField';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useThemedStyles } from '@ui/theme';
import {
  DEFAULT_SECURITY_PREFERENCES,
  type SecurityPreferencePatch,
  type SecurityPreferences,
  type SecuritySettings,
} from '@capabilities/application-security/securitySettings';
import { useLocalization } from '../../locale';
import { SettingsSubpage } from '../settings/SettingsSubpage';
import { createStyles } from './SecuritySettingsScreen.styles';

const subscribeNothing = () => () => {};
const defaults = () => DEFAULT_SECURITY_PREFERENCES;
const backgroundTimeouts = [0, 30000, 60000, 300000] as const;
type Props = Readonly<{
  onClose(): void;
  onChangePassphrase?: () => void;
  settings?: SecuritySettings;
  developerMode?: boolean;
  active?: boolean;
  passphraseChanged?: boolean;
}>;
export function SecuritySettingsScreen({
  onClose,
  onChangePassphrase,
  settings,
  developerMode = false,
  active = true,
  passphraseChanged = false,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const saved = useSyncExternalStore(settings?.subscribe ?? subscribeNothing, settings?.getSnapshot ?? defaults);
  const [patch, setPatch] = useState<Partial<SecurityPreferences>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [captureTicket, setCaptureTicket] = useState<symbol>();
  const pendingCapture = useRef<symbol | undefined>(undefined);
  const [present, setPresent] = useState(false);
  const [checkedReceipt, setCheckedReceipt] = useState<{ receipt?: string; current: boolean }>();
  const input = useRef<PassphraseInputHandle>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const currentScope = useRef({ active, settings, developerMode });
  currentScope.current = { active, settings, developerMode };
  const authorizedDraft = useRef<Partial<SecurityPreferences> | undefined>(undefined);
  const { ticket, open, clear: clearAuthorization, owns } = useReviewAuthorization(input, setPresent);
  const storedReceipt = saved.reviewedSigningEnrollmentReceipt;
  // A native read can fail temporarily. The switch displays consent, not device availability.
  const signingUnavailable = saved.biometricTransactionSigning === true &&
    checkedReceipt !== undefined && checkedReceipt.receipt === storedReceipt && !checkedReceipt.current;
  const value = { ...saved, ...patch };
  const changed = (signingUnavailable && patch.biometricTransactionSigning === true) ||
    Object.keys(patch).some(
      key => value[key as keyof SecurityPreferences] !== saved[key as keyof SecurityPreferences],
    );
  const captureOnIos = Platform.OS === 'ios';
  const captureLabel = t(captureOnIos ? 'security.settings.captureIOS' : 'security.settings.capture');
  const signingLabel = t('security.settings.transactionBiometrics');
  const signingNote = t('security.settings.transactionBiometricsNote');
  const supportsSigningEnrollment = settings?.supportsReviewedSigningEnrollment() === true;
  const requiresPassphrase = settings?.requiresPassphrase() === true;
  useEffect(() => {
    if (!active || !supportsSigningEnrollment || !settings || !storedReceipt) return;
    let generation = 0;
    const refresh = () => {
      const id = ++generation;
      setCheckedReceipt(undefined);
      void settings.isReviewedSigningCurrent().then(
        current => { if (generation === id) setCheckedReceipt({ receipt: storedReceipt, current }); },
        () => { if (generation === id) setCheckedReceipt({ receipt: storedReceipt, current: false }); },
      );
    };
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
      else { generation += 1; setCheckedReceipt(undefined); }
    });
    return () => {
      generation += 1;
      subscription.remove();
    };
  }, [active, settings, storedReceipt, supportsSigningEnrollment]);
  useEffect(() => {
    if (!changed) {
      authorizedDraft.current = undefined;
      clearAuthorization();
    }
  }, [changed, clearAuthorization]);
  const closeCapture = useCallback(() => {
    pendingCapture.current = undefined;
    setCaptureTicket(undefined);
  }, []);
  const ordinaryBiometricPending = useRef(false);
  const clear = useCallback(
    (reset: boolean) => {
      request.current?.abort();
      request.current = undefined;
      pendingCapture.current = undefined;
      ordinaryBiometricPending.current = false;
      authorizedDraft.current = undefined;
      clearAuthorization();
      if (reset) {
        setBusy(false);
        setError(false);
        setPatch({});
        closeCapture();
      }
    },
    [clearAuthorization, closeCapture],
  );
  useEffect(() => {
    if (!active) clear(true);
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active' && !(state === 'inactive' && ordinaryBiometricPending.current)) clear(true);
    });
    return () => {
      clear(false);
      sub.remove();
    };
  }, [active, settings, clear]);
  const save = async (draft: Partial<SecurityPreferences>, passphrase: string) => {
    if (!settings || !canSave()) return;
    const owner = new AbortController();
    request.current = owner;
    setBusy(true);
    setError(false);
    const enablingSigning = draft.biometricTransactionSigning === true;
    try {
      if (enablingSigning) {
        authorizedDraft.current = undefined;
        clearAuthorization();
      }
      if (enablingSigning) await settings.update(draft, passphrase, owner.signal, signingLabel);
      else await settings.update(draft, passphrase, owner.signal);
      if (!owner.signal.aborted) {
        authorizedDraft.current = undefined;
        clearAuthorization();
        setPatch({});
      }
    } catch (cause) {
      if (!owner.signal.aborted && !(cause && typeof cause === 'object' && 'code' in cause && cause.code === 'user-cancel'))
        setError(true);
    } finally {
      if (request.current === owner) {
        request.current = undefined;
        setBusy(false);
        setPresent(false);
      }
    }
  };
  const canSave = () =>
    currentScope.current.active &&
    settings !== undefined &&
    settings === currentScope.current.settings &&
    changed &&
    !request.current &&
    (AppState.currentState == null || AppState.currentState === 'active');
  const dismiss = () => {
    if (!owns(ticket)) return;
    clear(false);
    setBusy(false);
    setError(false);
  };
  const beginSave = () => {
    if (!canSave() || authorizedDraft.current) return;
    if (requiresPassphrase) {
      authorizedDraft.current = { ...patch };
      setError(false);
      open();
    } else {
      return save(patch, '');
    }
  };
  const confirmSave = () => {
    if (!canSave() || !owns(ticket) || !authorizedDraft.current) return;
    const passphrase = input.current?.consume();
    if (passphrase) return save(authorizedDraft.current, passphrase);
  };
  const canChange = () =>
    currentScope.current.active && settings !== undefined && settings === currentScope.current.settings &&
    !request.current && (AppState.currentState == null || AppState.currentState === 'active');

  const change = async (patch: SecurityPreferencePatch) => {
    if (!settings || !canChange() ||
        !Object.keys(patch).some(key => patch[key as keyof SecurityPreferencePatch] !== settings.getSnapshot()[key as keyof SecurityPreferencePatch]))
      return;
    const owner = new AbortController();
    request.current = owner;
    ordinaryBiometricPending.current = patch.biometricUnlock === true;
    setBusy(true);
    setError(false);
    try {
      await settings.updatePreference(patch, owner.signal, patch.biometricUnlock === true
        ? { reason: t('security.settings.biometric'), cancelLabel: t('common.cancel') }
        : undefined);
    } catch (cause) {
      if (!owner.signal.aborted && !(cause && typeof cause === 'object' &&
        'code' in cause && cause.code === 'session-auth-cancelled')) setError(true);
    } finally {
      if (request.current === owner) {
        request.current = undefined;
        ordinaryBiometricPending.current = false;
        setBusy(false);
      }
    }
  };
  const setCapture = (screenCaptureProtection: boolean) => {
    if (!canChange() || !currentScope.current.developerMode || pendingCapture.current) return;
    if (screenCaptureProtection) return change({ screenCaptureProtection });
    const id = Symbol();
    pendingCapture.current = id;
    setCaptureTicket(id);
  };
  const confirmCapture = () => {
    if (!captureTicket || captureTicket !== pendingCapture.current || !currentScope.current.developerMode || !canChange())
      return;
    closeCapture();
    return change({ screenCaptureProtection: false });
  };
  const biometricLabel = t('security.settings.biometric');
  const securityIcon = (name: AppIconName) => (
    <View style={styles.rowIcon}><AppIcon name={name} size={18} color={styles.body.color} /></View>
  );
  const locked = busy || captureTicket !== undefined || ticket !== undefined || !settings || !active;
  return (
    <SettingsSubpage title={t('security.policy.title')} onBack={onClose}>
      <Text accessibilityLiveRegion={passphraseChanged ? 'polite' : undefined} style={styles.body}>{t(passphraseChanged ? 'session.passphraseChanged' : 'security.policy.keys')}</Text>
      <View style={styles.card}>
        <ListRow
          appearance="security"
          leading={securityIcon('fingerprint')}
          title={biometricLabel}
          subtitle={t('security.settings.biometricNote')}
          trailing={
            <AppSwitch
              accessibilityLabel={biometricLabel}
              value={saved.biometricUnlock}
              disabled={locked}
              onValueChange={biometricUnlock => change({ biometricUnlock })}
            />
          }
        />
        {supportsSigningEnrollment ? (
          <ListRow
            appearance="security"
            leading={securityIcon('fingerprint')}
            title={signingLabel}
            subtitle={signingUnavailable ? t('security.settings.transactionBiometricsUnavailable') : signingNote}
            trailing={
              <AppSwitch
                accessibilityLabel={signingLabel}
                value={value.biometricTransactionSigning === true}
                disabled={locked || (!requiresPassphrase && value.biometricTransactionSigning !== true)}
                onValueChange={biometricTransactionSigning => setPatch(p => ({ ...p, biometricTransactionSigning }))}
              />
            }
          />
        ) : null}
        <View style={styles.timeout}>
          <SelectField
            appearance="setting"
            label={t('security.settings.timeout')}
            leading={securityIcon('clock')}
            value={String(saved.backgroundTimeoutMs)}
            options={backgroundTimeouts.map(timeout => ({
              value: String(timeout),
              label: t(`security.settings.timeout${timeout}`),
            }))}
            disabled={locked}
            onValueChange={timeout => {
              const selected = backgroundTimeouts.find(option => String(option) === timeout);
              if (selected !== undefined) void change({ backgroundTimeoutMs: selected });
            }}
          />
        </View>
        {Platform.OS === 'android' || captureOnIos ? (
          <ListRow
            appearance="security"
            leading={securityIcon('shieldCheck')}
            last
            title={captureLabel}
            subtitle={t(captureOnIos ? 'security.settings.captureIOSNote' : 'security.settings.captureNote')}
            trailing={
              <AppSwitch
                accessibilityLabel={captureLabel}
                value={!developerMode || saved.screenCaptureProtection}
                disabled={locked || !developerMode}
                onValueChange={setCapture}
              />
            }
          />
        ) : null}
      </View>
      {changed ? <Button label={t('security.settings.save')} disabled={locked} onPress={beginSave} /> : null}
      <PassphrasePrompt
        visible={ticket !== undefined}
        active={active}
        description={authorizedDraft.current?.biometricTransactionSigning === true ? signingNote : undefined}
        confirmLabel={authorizedDraft.current?.biometricTransactionSigning === true ? signingLabel : undefined}
        inputRef={input}
        busy={busy}
        hasValue={present}
        onPresenceChange={setPresent}
        onConfirm={confirmSave}
        onCancel={dismiss}
        onExpire={dismiss}
        error={ticket !== undefined && error ? t('security.settings.error') : undefined}
      />
      {error && ticket === undefined ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t(supportsSigningEnrollment ? 'security.settings.error' : 'security.settings.preferenceError')}
        </Text>
      ) : null}
      {onChangePassphrase ? (
        <View style={[styles.card, styles.recoveryLinks]}>
          <ListRow appearance="security" last leading={securityIcon('lock')} title={t('recovery.change')} onPress={onChangePassphrase} navigation />
        </View>
      ) : null}
      <BottomSheet visible={captureTicket !== undefined && active && developerMode} onClose={closeCapture}
        title={t(captureOnIos ? 'security.settings.allowCaptureIOS' : 'security.settings.allowCapture')} variant="content">
        <ScrollView contentContainerStyle={styles.modalContent}>
          <Text style={styles.body}>
            {t(captureOnIos ? 'security.settings.captureIOSWarning' : 'security.settings.captureWarning')}
          </Text>
          <View style={styles.dialogActions}>
            <View style={styles.dialogAction}>
              <Button label={t('common.cancel')} onPress={closeCapture} variant="secondary" />
            </View>
            <View style={styles.dialogAction}>
              <Button label={t(captureOnIos ? 'security.settings.allowCaptureIOS' : 'security.settings.allowCapture')} onPress={confirmCapture} />
            </View>
          </View>
        </ScrollView>
      </BottomSheet>
    </SettingsSubpage>
  );
}
