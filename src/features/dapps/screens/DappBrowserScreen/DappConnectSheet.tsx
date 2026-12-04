import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BottomSheet } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';

import { useLocalization } from '../../../../locale';
import { createConnectSheetStyles } from './connectStyles';

type Props = Readonly<{
  visible: boolean;
  origin: string;
  address: string;
  networkLabel: string;
  onAllowOnce: () => void;
  onAllowAlways: () => void;
  onReject: () => void;
}>;

export function DappConnectSheet({
  visible,
  origin,
  address,
  networkLabel,
  onAllowOnce,
  onAllowAlways,
  onReject,
}: Props): React.JSX.Element {
  const { t } = useLocalization();
  const styles = useThemedStyles(createConnectSheetStyles);
  let hostname = origin;
  try {
    hostname = new URL(origin).hostname;
  } catch {
    hostname = origin;
  }

  return (
    <BottomSheet closeLabel={t('dapps.permission.reject')} onClose={onReject} visible={visible}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.sheet}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.connectTitle}>{t('dapps.permission.connectTitle')}</Text>
          <NativeButton label={t('dapps.permission.reject')} onPress={onReject} size="sm" variant="secondary" />
        </View>
        <View style={styles.hero}>
          <Text selectable style={styles.address}>
            {address}
          </Text>
          <View style={styles.avatar}>
            <Text allowFontScaling={false} style={styles.avatarText}>
              {hostname.slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.name}>{hostname}</Text>
          <Text selectable style={styles.origin}>
            {origin}
          </Text>
          <Text style={styles.message}>{t('dapps.permission.connectMessage')}</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardLabel}>{t('dapps.permission.network')}</Text>
          <Text style={styles.cardValue}>{networkLabel}</Text>
        </View>
        <Text style={styles.hint}>{t('dapps.permission.manageHint')}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={onAllowOnce} style={[styles.action, styles.secondary]}>
            <Text style={[styles.actionText, styles.secondaryText]}>{t('dapps.permission.allowOnce')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onAllowAlways} style={styles.action}>
            <Text style={styles.actionText}>{t('dapps.permission.allowAlways')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
