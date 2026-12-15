import React from 'react';
import { Text, View } from 'react-native';

import { useLocalization } from '../../locale';
import { useThemedStyles } from '@ui/theme';

import { createStyles } from './styles';

export function PendingBackupBadge() {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.hiddenBadge, styles.backupBadge]}>
      <View style={styles.backupDot} />
      <Text style={styles.hiddenBadgeText}>{t('accounts.backup.pendingBadge')}</Text>
    </View>
  );
}
