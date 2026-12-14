import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import { useThemedStyles } from '../../ui/theme';

import { createStyles } from './AboutScreen.styles';
import { useLocalization } from '../../locale';

type Props = Readonly<{
  onBack: () => void;
  appName: string;
  projectName: string;
  isMainnet: boolean;
}>;

export function AboutScreen({ onBack, appName, projectName, isMainnet }: Props) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();

  return (
    <Screen nativeID={lockFrostSurface.about} scrollable={false} contentInset="none">
      <CenteredPageHeader title={t('settings.about')} backLabel={t('common.back')} onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.logo}>
            <View style={styles.logoDot} />
          </View>
          <Text style={styles.appName}>{appName}</Text>
          <Text style={styles.tagline}>{t('settings.aboutTagline')}</Text>
        </View>

        <View style={styles.rows}>
          <InfoRow label={t('settings.project')} value={projectName} />
          <InfoRow
            label={t('settings.network')}
            value={t(isMainnet ? 'networkManage.name.stellar-mainnet' : 'networkManage.name.stellar-testnet')}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

function InfoRow({ label, value }: Readonly<{ label: string; value: string }>) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text numberOfLines={2} style={styles.infoValue}>
        {value}
      </Text>
    </View>
  );
}
