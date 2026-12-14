import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import type { NetworkId } from '@capabilities/network/networkPreferences';
import { AppModal } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { createStyles } from './NetworkNodeConfirmationDialog.styles';

export function NetworkNodeConfirmationDialog({
  networkId,
  endpoint,
  switchingNetwork,
  busy,
  error,
  onCancel,
  onConfirm,
}: Readonly<{
  networkId: NetworkId;
  endpoint: string;
  switchingNetwork: boolean;
  busy: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const network = t(`networkManage.name.${networkId}`);
  const title = switchingNetwork ? t('networkSwitch.switchTitle', { network }) : t('networkSwitch.useNodeTitle');
  const detail = t(switchingNetwork ? 'networkSwitch.switchDetail' : 'networkSwitch.useNodeDetail');

  return (
    <AppModal
      visible
      onRequestClose={onCancel}
      closeLabel={t('networkManage.cancel')}
      presentation="dialog"
      compactDialog
      swipeToDismiss={false}
    >
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View style={styles.target}>
          <Text style={styles.network} accessibilityLabel={`${t('settings.network')}: ${network}`}>
            {network}
          </Text>
          <Text selectable style={styles.endpoint} accessibilityLabel={`${t('networkManage.endpoint')}: ${endpoint}`}>
            {endpoint}
          </Text>
        </View>
        <Text style={styles.detail}>{detail}</Text>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t(error)}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <View style={styles.action}>
            <NativeButton appearance="interface-flow" label={t('networkManage.cancel')} onPress={onCancel} variant="quiet" />
          </View>
          <View style={styles.action}>
            <NativeButton
              appearance="interface-flow"
              label={t(
                busy
                  ? 'networkManage.working'
                  : switchingNetwork
                    ? 'networkSwitch.switchAction'
                    : 'networkManage.select',
              )}
              disabled={busy}
              onPress={onConfirm}
            />
          </View>
        </View>
      </ScrollView>
    </AppModal>
  );
}
