import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import { BottomSheet, Button } from '@ui/components';
import { SettingsToggleRow } from './SettingsToggleRow';
import React, { useRef, useState, useSyncExternalStore } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import { homeBalancesHidden } from '@capabilities/preferences/generalPreferences';
import { DEFAULT_NETWORK_PREFERENCES } from '@capabilities/network/networkPreferences';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { SettingsSubpage } from './SettingsSubpage';
import { useGeneralPreferences } from './generalPreferences';
import { createStyles } from './SettingsAdvanced.styles';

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

  const setHomeIdentityHidden = (value: boolean) => {
    if (!controller) return;
    setSaveFailed(false);
    try {
      const current = controller.getSnapshot();
      // Older records inherited balance visibility from the combined switch.
      // Preserve that effective value before editing the identity preference.
      controller.update(current.hideHomeBalances === undefined
        ? { discreetHome: value, hideHomeBalances: homeBalancesHidden(current) }
        : { discreetHome: value });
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
      <View style={styles.privacyGroups}>
        <View style={styles.card}>
          <SettingsToggleRow title={t('settings.privacy.tokenImages')} last disclosure
            subtitle={[t('settings.privacy.tokenImagesInfo'), t('settings.privacy.tokenImagesNetworkInfo')].join(' ')}
            disabled={!settings || saving || snapshot.busy} onValueChange={setExternalTokenImages}
            value={snapshot.preferences.externalTokenImagesEnabled !== false} />
        </View>
        <View style={styles.card}>
          <SettingsToggleRow title={t('settings.privacy.accountAvatars')} last disclosure subtitle={t('settings.privacy.accountAvatarsSummary')}
            disabled={!settings || saving || snapshot.busy} onValueChange={setAccountAvatars}
            value={snapshot.preferences.externalAccountAvatarsEnabled === true} />
        </View>
        {dappLogosAvailable ? (
          <View style={styles.card}>
            <SettingsToggleRow title={t('settings.privacy.dappLogos')} last disclosure subtitle={t('settings.privacy.dappLogosInfo')}
              disabled={!settings || saving || snapshot.busy} onValueChange={setExternalDappLogos}
              value={snapshot.preferences.externalDappLogosEnabled !== false} />
          </View>
        ) : null}
        <View style={styles.card}>
          <SettingsToggleRow title={t('settings.privacy.discreetHome')} last
            disabled={!controller} onValueChange={setHomeIdentityHidden} value={preferences.discreetHome === true} />
        </View>
      </View>
      {!settings ? <Text style={styles.note}>{t('settings.controlsUnavailable')}</Text> : null}
      {saveFailed ? <Text accessibilityRole="alert" style={styles.error}>{t('settings.privacy.saveFailed')}</Text> : null}
      <BottomSheet title={t('settings.privacy.avatarConsentTitle')} visible={avatarPrompt} variant="content" onClose={() => setAvatarPrompt(false)}>
        <ScrollView style={styles.consentScroll} contentContainerStyle={styles.consentContent}>
          <Text style={styles.note}>{t('settings.privacy.accountAvatarsInfo')}</Text>
          <Text style={styles.disclosure}>{t('settings.privacy.avatarConsentDetail')}</Text>
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button label={t('settings.privacy.avatarConsentCancel')} variant="secondary" onPress={() => setAvatarPrompt(false)} />
            </View>
            <View style={styles.action}>
              <Button label={t('settings.privacy.avatarConsentAccept')} onPress={() => {
                if (!avatarPrompt) return;
                setAvatarPrompt(false);
                persistAccountAvatars(true, true);
              }} />
            </View>
          </View>
        </ScrollView>
      </BottomSheet>
    </SettingsSubpage>
  );
}
