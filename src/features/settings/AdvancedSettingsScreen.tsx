import React, { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import { ListRow } from '@ui/components';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { NetworkManagement } from './NetworkManagement';
import { SettingsSubpage } from './SettingsSubpage';
import { createStyles } from './SettingsAdvanced.styles';

export function AdvancedSettingsScreen({
  settings,
  onBack,
  onOpenNetwork,
  onOpenLogs,
  appVersion,
  sessionId,
}: Readonly<{ settings?: NetworkSettings; onBack: () => void; onOpenNetwork: () => void; onOpenLogs?: () => void; appVersion?: string; sessionId?: string }>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  return (
    <SettingsSubpage title={t('settings.advanced')} onBack={onBack}>
      <View style={styles.card}>
        <ListRow appearance="settings" wrapSubtitle last title={t('settings.network')} subtitle={t('settings.networkDetail')} onPress={onOpenNetwork} navigation />
      </View>
      <Text accessibilityRole="header" style={styles.section}>{t('settings.releaseInformation')}</Text>
      <View style={styles.card}>
        <ListRow appearance="settings" last title={t('settings.version')} subtitle={appVersion ?? t('settings.unavailable')} />
      </View>
      <Text accessibilityRole="header" style={styles.section}>{t('settings.debug')}</Text>
      <View style={styles.card}>
        {settings ? (
          <DeveloperSection settings={settings} onOpenLogs={onOpenLogs} sessionId={sessionId} />
        ) : (
          <ListRow appearance="settings" wrapSubtitle last title={t('settings.developerMode')} subtitle={t('settings.controlsUnavailable')} />
        )}
      </View>
    </SettingsSubpage>
  );
}
function DeveloperSection({ settings, onOpenLogs, sessionId }: Readonly<{ settings: NetworkSettings; onOpenLogs?: () => void; sessionId?: string }>) {
  const { t } = useLocalization();
  const snapshot = useSyncExternalStore(settings.subscribe, settings.getSnapshot);
  return (
    <>
      <NetworkManagement settings={settings} section="developer-mode" />
      {snapshot.preferences.developerMode ? (
        <>
          <ListRow appearance="settings" wrapSubtitle title={t('preferences.sessionId')} subtitle={sessionId ?? t('settings.unavailable')} />
          <ListRow appearance="settings" last title={t('settings.sessionLogs')} onPress={onOpenLogs} navigation />
        </>
      ) : null}
    </>
  );
}
