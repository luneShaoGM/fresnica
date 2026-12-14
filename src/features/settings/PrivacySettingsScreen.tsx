import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import { AppModal, Button } from '@ui/components';
import React, { useRef, useState, useSyncExternalStore } from 'react';
import { Switch, Text, View } from 'react-native';
import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import { DEFAULT_NETWORK_PREFERENCES } from '@capabilities/network/networkPreferences';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { SettingsSubpage } from './SettingsSubpage';
import { useGeneralPreferences } from './generalPreferences';
import { createStyles } from './SettingsSubpage.styles';

const FALLBACK = Object.freeze({
  preferences: DEFAULT_NETWORK_PREFERENCES,
  busy: false,
  interruption: 0,
  tests: Object.freeze({}),
});
const noopSubscribe = () => () => {};

export function PrivacySettingsScreen({
  settings,
  dappLogosAvailable,
  onBack,
}: Readonly<{
  settings?: NetworkSettings;
  dappLogosAvailable?: boolean;
  onBack: () => void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const snapshot = useSyncExternalStore(
    settings?.subscribe ?? noopSubscribe,
    settings?.getSnapshot ?? (() => FALLBACK),
  );
  const { controller, preferences } = useGeneralPreferences();
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [avatarPrompt, setAvatarPrompt] = useState(false);
  const avatarFlight = useRef(false);

  const setDiscreetHome = (value: boolean) => {
    if (!controller) return;
    setSaveFailed(false);
    try {
      controller.update({ discreetHome: value });
    } catch {
      setSaveFailed(true);
    }
  };

  const setExternalDappLogos = (value: boolean) => {
    if (!settings || !dappLogosAvailable || saving || snapshot.busy) return;
    setSaving(true);
    setSaveFailed(false);
    settings
      .setExternalDappLogosEnabled(value)
      .catch(() => setSaveFailed(true))
      .finally(() => setSaving(false));
  };

  const setExternalTokenImages = (value: boolean) => {
    if (!settings || saving || snapshot.busy) return;
    setSaving(true);
    setSaveFailed(false);
    settings
      .setExternalTokenImagesEnabled(value)
      .catch(() => setSaveFailed(true))
      .finally(() => setSaving(false));
  };

  const persistAccountAvatars = (value: boolean, disclosureAccepted = false) => {
    if (!settings || saving || snapshot.busy || avatarFlight.current) return;
    avatarFlight.current = true;
    setSaving(true);
    setSaveFailed(false);
    settings
      .setExternalAccountAvatarsEnabled(value, disclosureAccepted)
      .catch(() => setSaveFailed(true))
      .finally(() => {
        avatarFlight.current = false;
        setSaving(false);
      });
  };
  const setAccountAvatars = (value: boolean) => {
    if (!settings || saving || snapshot.busy || avatarFlight.current) return;
    if (value && snapshot.preferences.externalAccountAvatarsConsentVersion !== 2) {
      setSaveFailed(false);
      setAvatarPrompt(true);
    } else persistAccountAvatars(value);
  };

  return (
    <SettingsSubpage nativeID={lockFrostSurface['privacy-settings']} title={t('settings.privacy')} onBack={onBack}>
      <View style={styles.section}>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleTitle}>{t('settings.privacy.tokenImages')}</Text>
          <Switch
            accessibilityLabel={t('settings.privacy.tokenImages')}
            disabled={!settings || saving || snapshot.busy}
            onValueChange={setExternalTokenImages}
            value={snapshot.preferences.externalTokenImagesEnabled !== false}
          />
        </View>
        <Text style={styles.label}>{t('settings.privacy.tokenImagesInfo')}</Text>
        <Text style={styles.label}>{t('settings.privacy.tokenImagesNetworkInfo')}</Text>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleTitle}>{t('settings.privacy.accountAvatars')}</Text>
          <Switch
            accessibilityLabel={t('settings.privacy.accountAvatars')}
            disabled={!settings || saving || snapshot.busy}
            onValueChange={setAccountAvatars}
            value={snapshot.preferences.externalAccountAvatarsEnabled === true}
          />
        </View>
        <Text style={styles.label}>{t('settings.privacy.accountAvatarsInfo')}</Text>
        {dappLogosAvailable ? (
          <>
            <View style={styles.toggleRow}>
              <Text style={styles.toggleTitle}>{t('settings.privacy.dappLogos')}</Text>
              <Switch
                accessibilityLabel={t('settings.privacy.dappLogos')}
                disabled={!settings || saving || snapshot.busy}
                onValueChange={setExternalDappLogos}
                value={snapshot.preferences.externalDappLogosEnabled !== false}
              />
            </View>
            <Text style={styles.label}>{t('settings.privacy.dappLogosInfo')}</Text>
          </>
        ) : null}
        <View style={styles.toggleRow}>
          <Text style={styles.toggleTitle}>{t('settings.privacy.discreetHome')}</Text>
          <Switch
            accessibilityLabel={t('settings.privacy.discreetHome')}
            disabled={!controller}
            onValueChange={setDiscreetHome}
            value={preferences.discreetHome === true}
          />
        </View>
        <Text style={styles.label}>{t('settings.privacy.discreetHomeInfo')}</Text>
        {!settings ? <Text style={styles.label}>{t('settings.controlsUnavailable')}</Text> : null}
        {saveFailed ? <Text style={styles.label}>{t('settings.privacy.saveFailed')}</Text> : null}
      </View>
      <AppModal visible={avatarPrompt} onRequestClose={() => setAvatarPrompt(false)} scrollable>
        <View style={styles.dialogContent}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('settings.privacy.avatarConsentTitle')}
          </Text>
          <Text style={styles.label}>{t('settings.privacy.accountAvatarsInfo')}</Text>
          <Text style={styles.label}>{t('settings.privacy.avatarConsentDetail')}</Text>
          <Button
            label={t('settings.privacy.avatarConsentAccept')}
            onPress={() => {
              if (!avatarPrompt) return;
              setAvatarPrompt(false);
              persistAccountAvatars(true, true);
            }}
          />
          <Button
            label={t('settings.privacy.avatarConsentCancel')}
            variant="secondary"
            onPress={() => setAvatarPrompt(false)}
          />
        </View>
      </AppModal>
    </SettingsSubpage>
  );
}
