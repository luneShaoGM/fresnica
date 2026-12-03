import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, Switch, Text, View } from 'react-native';
import { AppModal, Button, ListRow } from '@ui/components';
import { SelectField } from '@ui/components/SelectField';
import { PassphraseInput, type PassphraseInputHandle } from '@ui/components/PassphraseInput';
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
  const value = { ...saved, ...patch };
  const changed = Object.keys(patch).some(
    key => value[key as keyof SecurityPreferences] !== saved[key as keyof SecurityPreferences],
  );
  const captureOnIos = Platform.OS === 'ios';
  const captureLabel = t(captureOnIos ? 'security.settings.captureIOS' : 'security.settings.capture');
  const requiresPassphrase = settings?.requiresPassphrase() === true;
  useEffect(() => {
    if (!changed) {
      input.current?.clear();
      setPresent(false);
    }
  }, [changed]);
  const clear = (reset: boolean) => {
    request.current?.abort();
    request.current = undefined;
    input.current?.clear();
    if (reset) {
      setBusy(false);
      setPresent(false);
      setPatch({});
      setCaptureWarning(false);
    }
  };
  useEffect(() => {
    if (!active) clear(true);
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') clear(true);
    });
    return () => {
      clear(false);
      sub.remove();
    };
  }, [active, settings]);
  const save = async () => {
    if (!active || !settings || !changed || request.current) return;
    const owner = new AbortController();
    request.current = owner;
    const passphrase = input.current?.consume() ?? '';
    setBusy(true);
    setError(false);
    try {
      await settings.update(patch, passphrase, owner.signal);
      if (!owner.signal.aborted) setPatch({});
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
            disabled={busy || !settings || !active}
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
        disabled={busy || !settings || !active}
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
              disabled={busy || !settings || !developerMode || !active}
              onValueChange={enabled => {
                if (!enabled) setCaptureWarning(true);
                else setPatch(p => ({ ...p, screenCaptureProtection: true }));
              }}
            />
          }
        />
      ) : null}
      {requiresPassphrase && changed ? (
        <View style={styles.field}>
          <Text style={styles.body}>{t('recovery.current')}</Text>
          <PassphraseInput
            ref={input}
            label={t('recovery.current')}
            hint={t('recovery.fresh')}
            style={styles.input}
            disabled={busy}
            onPresenceChange={setPresent}
          />
        </View>
      ) : null}
      {changed ? (
        <Button
          label={t('security.settings.save')}
          disabled={busy || !settings || (requiresPassphrase && !present)}
          onPress={save}
        />
      ) : null}
      {error ? (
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
