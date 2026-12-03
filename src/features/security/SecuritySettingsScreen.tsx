import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, Switch, Text, View } from 'react-native';
import { AppModal, Button, ListRow } from '@ui/components';
import { SelectField } from '@ui/components/SelectField';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useThemedStyles } from '@ui/theme';
import {
  DEFAULT_SECURITY_PREFERENCES,
  type SecurityPreferences,
  type SecuritySettings,
} from '@capabilities/application-security/securitySettings';
import { useLocalization } from '../../locale';
import { SettingsSubpage } from '../settings/SettingsSubpage';
import { createStyles } from './SessionUnlockScreen/styles';

const subscribeNothing = () => () => {};
const defaults = () => DEFAULT_SECURITY_PREFERENCES;
const backgroundTimeouts = [0, 30000, 60000, 300000] as const;
type Props = Readonly<{
  onClose(): void;
  onChangePassphrase?: () => void;
  settings?: SecuritySettings;
  developerMode?: boolean;
  active?: boolean;
}>;
export function SecuritySettingsScreen({
  onClose,
  onChangePassphrase,
  settings,
  developerMode = false,
  active = true,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const saved = useSyncExternalStore(settings?.subscribe ?? subscribeNothing, settings?.getSnapshot ?? defaults);
  const [patch, setPatch] = useState<Partial<SecurityPreferences>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [captureWarning, setCaptureWarning] = useState(false);
  const [present, setPresent] = useState(false);
  const input = useRef<PassphraseInputHandle>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const currentScope = useRef({ active, settings });
  currentScope.current = { active, settings };
  const authorizedDraft = useRef<Partial<SecurityPreferences> | undefined>(undefined);
  const { ticket, open, clear: clearAuthorization, owns } = useReviewAuthorization(input, setPresent);
  const value = { ...saved, ...patch };
  const changed = Object.keys(patch).some(
    key => value[key as keyof SecurityPreferences] !== saved[key as keyof SecurityPreferences],
  );
  const captureOnIos = Platform.OS === 'ios';
  const captureLabel = t(captureOnIos ? 'security.settings.captureIOS' : 'security.settings.capture');
  const requiresPassphrase = settings?.requiresPassphrase() === true;
  useEffect(() => {
    if (!changed) {
      authorizedDraft.current = undefined;
      clearAuthorization();
    }
  }, [changed, clearAuthorization]);
  const clear = useCallback(
    (reset: boolean) => {
      request.current?.abort();
      request.current = undefined;
      authorizedDraft.current = undefined;
      clearAuthorization();
      if (reset) {
        setBusy(false);
        setError(false);
        setPatch({});
        setCaptureWarning(false);
      }
    },
    [clearAuthorization],
  );
  useEffect(() => {
    if (!active) clear(true);
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') clear(true);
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
    try {
      await settings.update(draft, passphrase, owner.signal);
      if (!owner.signal.aborted) {
        authorizedDraft.current = undefined;
        clearAuthorization();
        setPatch({});
      }
    } catch {
      if (!owner.signal.aborted) setError(true);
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
  const locked = busy || ticket !== undefined || !settings || !active;
  return (
    <SettingsSubpage title={t('security.policy.title')} onBack={onClose}>
      <Text style={styles.body}>{t('security.policy.keys')}</Text>
      <ListRow
        title={t('security.settings.biometric')}
        subtitle={t('security.settings.biometricNote')}
        trailing={
          <Switch
            accessibilityLabel={t('security.settings.biometric')}
            value={value.biometricUnlock}
            disabled={locked}
            onValueChange={biometricUnlock => setPatch(p => ({ ...p, biometricUnlock }))}
          />
        }
      />
      <SelectField
        label={t('security.settings.timeout')}
        value={String(value.backgroundTimeoutMs)}
        options={backgroundTimeouts.map(timeout => ({
          value: String(timeout),
          label: t(`security.settings.timeout${timeout}`),
        }))}
        disabled={locked}
        onValueChange={timeout => {
          const selected = backgroundTimeouts.find(option => String(option) === timeout);
          if (selected !== undefined) setPatch(p => ({ ...p, backgroundTimeoutMs: selected }));
        }}
      />
      {Platform.OS === 'android' || captureOnIos ? (
        <ListRow
          title={captureLabel}
          subtitle={t(captureOnIos ? 'security.settings.captureIOSNote' : 'security.settings.captureNote')}
          trailing={
            <Switch
              accessibilityLabel={captureLabel}
              value={!developerMode || value.screenCaptureProtection}
              disabled={locked || !developerMode}
              onValueChange={enabled => {
                if (!enabled) setCaptureWarning(true);
                else setPatch(p => ({ ...p, screenCaptureProtection: true }));
              }}
            />
          }
        />
      ) : null}
      {changed ? <Button label={t('security.settings.save')} disabled={locked} onPress={beginSave} /> : null}
      <PassphrasePrompt
        visible={ticket !== undefined}
        active={active}
        title={t('security.settings.save')}
        label={t('recovery.current')}
        hint={t('recovery.fresh')}
        confirmLabel={t('passphrase.prompt.confirm')}
        cancelLabel={t('common.cancel')}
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
        <Text accessibilityRole="alert" style={styles.body}>
          {t('security.settings.error')}
        </Text>
      ) : null}
      {onChangePassphrase ? <ListRow title={t('recovery.change')} onPress={onChangePassphrase} navigation /> : null}
      <AppModal visible={captureWarning} onRequestClose={() => setCaptureWarning(false)} scrollable>
        <View style={styles.modalContent}>
          <Text style={styles.body}>
            {t(captureOnIos ? 'security.settings.captureIOSWarning' : 'security.settings.captureWarning')}
          </Text>
          <Button
            label={t(captureOnIos ? 'security.settings.allowCaptureIOS' : 'security.settings.allowCapture')}
            onPress={() => {
              setPatch(p => ({ ...p, screenCaptureProtection: false }));
              setCaptureWarning(false);
            }}
          />
          <Button label={t('common.cancel')} onPress={() => setCaptureWarning(false)} variant="secondary" />
        </View>
      </AppModal>
    </SettingsSubpage>
  );
}
