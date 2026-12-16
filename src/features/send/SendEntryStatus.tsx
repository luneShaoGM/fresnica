import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import { NativeButton } from '@ui/components/NativeButton';
import { NativeStateView } from '@ui/components/NativeStateView';

import { useLocalization } from '../../locale';
import { useThemedStyles } from '../../ui/theme';
import { SendFormSkeleton } from './SendFormSkeleton';
import { createSendStatusStyles } from './styles';

export function SendEntryStatus({
  state,
  onRetry,
  payerPicker,
  recoveryError,
}: Readonly<{
  state: { kind: 'loading' } | { kind: 'blocked'; title: string; description?: string };
  onRetry?: () => void;
  payerPicker?: React.ReactNode;
  recoveryError?: string;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createSendStatusStyles);

  const recoveryMessage = recoveryError ? (
    <Text accessibilityLiveRegion="polite" style={styles.messageText}>{recoveryError}</Text>
  ) : null;

  if (state.kind === 'loading') {
    return <SendFormSkeleton payerPicker={payerPicker}>{recoveryMessage}</SendFormSkeleton>;
  }

  return (
    <ScrollView contentContainerStyle={styles.messageBody}>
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
      {payerPicker ? <View style={styles.payerPicker}>{payerPicker}</View> : null}
      {recoveryMessage}
    </ScrollView>
  );
}
