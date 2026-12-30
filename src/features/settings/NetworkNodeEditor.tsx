import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Field } from '@ui/components';
import { bottomSheetContentScrollStyle } from '@ui/components/BottomSheet';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { createStyles } from './NetworkSwitchModal.styles';

/** One approved node editor content, embedded in the Home switcher or a standalone business sheet. */
export function NetworkNodeEditor({
  network, endpoint, onChangeEndpoint, busy, submitLabel, submitDisabled, onSubmit, onCancel, notice, error, embedded = false,
}: Readonly<{
  network: string;
  endpoint: string;
  onChangeEndpoint: (value: string) => void;
  busy: boolean;
  submitLabel: string;
  submitDisabled?: boolean;
  onSubmit: () => void | Promise<void>;
  onCancel: () => void;
  notice?: string;
  error?: string;
  embedded?: boolean;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const content = (
    <>
      <View style={styles.homeCard}>
        <Text style={styles.homeName}>{network}</Text>
        <Field
          label={t('networkManage.endpoint')}
          placeholder="https://"
          value={endpoint}
          onChangeText={onChangeEndpoint}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={2048}
          editable={!busy}
        />
      </View>
      {notice ? <Text style={styles.status}>{notice}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={[styles.status, styles.failed]}>{error}</Text> : null}
      <NativeButton appearance="interface-flow" label={busy ? t('networkManage.working') : submitLabel}
        disabled={busy || submitDisabled || !endpoint.trim()} onPress={onSubmit} />
      <NativeButton appearance="interface-flow" label={t('networkManage.cancel')} variant="quiet" onPress={onCancel} />
    </>
  );
  return embedded ? content : (
    <ScrollView style={bottomSheetContentScrollStyle} contentContainerStyle={styles.homeContent}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>{content}</ScrollView>
  );
}
