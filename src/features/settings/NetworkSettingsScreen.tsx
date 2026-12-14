import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import { NetworkManagement } from './NetworkManagement';
import type { NodeHealthMonitor } from '@capabilities/network/NodeHealthMonitor';
import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import { useThemedStyles } from '../../ui/theme';

import { NetworkNodeHealth } from './NetworkNodeHealth';
import { createStyles } from './NetworkSettingsScreen.styles';
import { useLocalization } from '../../locale';

type Props = Readonly<{
  onBack: () => void;
  showBack?: boolean;
  monitor: NodeHealthMonitor;
  settings?: NetworkSettings;
  network: Readonly<{ id: string; horizonUrl: string; isMainnet: boolean }>;
}>;

export function NetworkSettingsScreen({ onBack, network, monitor, settings, showBack = true }: Props) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={t('settings.network')} backLabel={t('common.back')} onBack={showBack ? onBack : undefined} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {!settings ? (
          <View style={styles.nodeList}>
            <Text accessibilityRole="header" style={styles.sectionLabel}>{t('settings.currentNetwork')}</Text>
            <View style={styles.nodeCard}>
              <InfoRow label={t('settings.network')} value={t(network.isMainnet ? 'networkManage.name.stellar-mainnet' : 'networkManage.name.stellar-testnet')} />
              <InfoRow label={t('settings.networkId')} value={network.id} />
              <InfoRow label={t('networkHealth.currentNode')} value={network.horizonUrl} endpoint />
            </View>
            <NetworkNodeHealth monitor={monitor} compact />
          </View>
        ) : null}
        {settings ? (
          <NetworkManagement settings={settings} monitor={monitor} section={showBack ? 'nodes' : 'all'} />
        ) : (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>{t('settings.readOnlyNetwork')}</Text>
            <Text style={styles.noticeText}>{t('settings.controlsUnavailable')}</Text>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

function InfoRow({ label, value, endpoint = false }: Readonly<{ label: string; value: string; endpoint?: boolean }>) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={[styles.infoRow, endpoint && styles.lastRow]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text selectable style={[styles.infoValue, endpoint && styles.mono]}>
        {value}
      </Text>
    </View>
  );
}
