import React from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import { NativeButton } from '@ui/components/NativeButton';
import { NativeStateView } from '@ui/components/NativeStateView';

import { useLocalization } from '../../locale';
import { useAppTheme, useThemedStyles } from '../../ui/theme';
import { createSendStatusStyles } from './styles';

export function SendEntryStatus({
  state,
  onRetry,
  payerPicker,
  recoveryError,
}: Readonly<{
  state: { kind: 'loading' } | { kind: 'blocked'; title: string; description: string };
  onRetry?: () => void;
  payerPicker?: React.ReactNode;
  recoveryError?: string;
}>) {
  const theme = useAppTheme();
  const { t } = useLocalization();
  const styles = useThemedStyles(createSendStatusStyles);

  return (
    <ScrollView contentContainerStyle={styles.messageBody}>
      {state.kind === 'loading' ? (
        <>
          <ActivityIndicator color={theme.colors.actionPrimary} />
          <Text accessibilityLiveRegion="polite" style={styles.messageText}>
            {t('send.loading.balances')}
          </Text>
        </>
      ) : (
        <NativeStateView
          title={state.title}
          description={state.description}
          tone="error"
          action={
            onRetry ? (
              <NativeButton label={t('send.step.recheckBalance')} onPress={onRetry} variant="secondary" />
            ) : undefined
          }
        />
      )}
      {payerPicker ? <View style={styles.payerPicker}>{payerPicker}</View> : null}
      {recoveryError ? (
        <Text accessibilityLiveRegion="polite" style={styles.messageText}>{recoveryError}</Text>
      ) : null}
    </ScrollView>
  );
}
