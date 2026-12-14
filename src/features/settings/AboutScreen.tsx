import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import React from 'react';
import { Text, View } from 'react-native';

import { Card, ListRow } from '@ui/components';
import { AppBrandMark } from '@ui/components/AppBrandMark';
import { useThemedStyles } from '@ui/theme';

import { useLocalization } from '../../locale';
import { createStyles } from './AboutScreen.styles';
import { SettingsSubpage } from './SettingsSubpage';

type Props = Readonly<{
  onBack: () => void;
  appName: string;
  appVersion?: string;
}>;

export function AboutScreen({ onBack, appName, appVersion }: Props) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  return (
    <SettingsSubpage nativeID={lockFrostSurface.about} title={t('settings.about')} onBack={onBack}>
      <View style={styles.hero}>
        <View style={styles.logo}><AppBrandMark variant="actions" size={72} /></View>
        <Text accessibilityRole="header" style={styles.appName}>{appName}</Text>
        <Text style={styles.tagline}>{t('settings.aboutTagline')}</Text>
      </View>
      <Card inset={false}>
        <ListRow appearance="settings" last title={t('settings.version')} subtitle={appVersion || '—'} />
      </Card>
    </SettingsSubpage>
  );
}
