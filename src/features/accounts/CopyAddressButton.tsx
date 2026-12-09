import React, { useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { TransactionDetailAction } from '@ui/components/TransactionResult/TransactionDetailsSection';
import { SmallCopy } from '@ui/components/SmallIcons';
import { FeedbackContext } from '@ui/feedback';
import { formatPublicAddress, formatPublicIdentifier } from '@ui/formatPublicAddress';
import { useAppTheme, useThemedStyles } from '@ui/theme';

import { useLocalization } from '../../locale';
import { createStyles } from './styles';

type Props = Readonly<{
  address: string;
  copyPublicText: (text: string) => Promise<void>;
  numberOfLines?: number;
  addressStyle?: StyleProp<TextStyle>;
  fullHash?: boolean;
  kind?: 'address' | 'transaction-hash';
  buttonOnly?: boolean;
}>;

export function CopyAddressButton({
  address,
  copyPublicText,
  numberOfLines = 1,
  addressStyle,
  kind = 'address',
  fullHash = false,
  buttonOnly = false,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const feedback = useContext(FeedbackContext);
  const isHash = kind === 'transaction-hash';
  const showFullHash = isHash && fullHash;
  const compact = !isHash && numberOfLines === 1;
  const display = isHash && !showFullHash ? formatPublicIdentifier(address) : compact ? formatPublicAddress(address) : address;
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const messages = {
    copied: t(isHash ? 'activity.detail.hashCopy.success' : 'accounts.copy.success'),
    error: t(isHash ? 'activity.detail.hashCopy.error' : 'accounts.copy.error'),
  };
  const copy = async () => {
    if (status === 'copying') return;
    feedback?.();
    setStatus('copying');
    let result: 'copied' | 'error' = 'copied';
    try {
      await copyPublicText(address);
    } catch {
      result = 'error';
    }
    if (!mounted.current) return;
    setStatus(result);
    // Android announces the visible live region; iOS needs an explicit announcement.
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(messages[result]);
    }
  };

  if (buttonOnly) {
    return (
      <View style={styles.copyBlock}>
        <TransactionDetailAction
          label={t(status === 'copied' ? 'swap.result.copiedHash' : 'activity.detail.hashCopy.action')}
          disabled={status === 'copying'}
          busy={status === 'copying'}
          onPress={copy}
        />
        {status === 'error' ? (
          <Text accessibilityLiveRegion="polite" style={[styles.copyFeedback, styles.copyError]}>{messages.error}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.copyBlock}>
      <View style={[styles.copyAddressRow, showFullHash ? styles.copyAddressRowSpread : isHash ? styles.copyAddressRowEnd : undefined]}>
        <Text
          numberOfLines={showFullHash ? undefined : numberOfLines}
          accessibilityLabel={display === address ? undefined : address}
          selectable={showFullHash || (!isHash && !compact)}
          style={[styles.address, styles.copyAddressText, addressStyle]}
        >
          {display}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(isHash ? 'activity.detail.hashCopy.action' : 'accounts.copy.action')}
          accessibilityState={{ disabled: status === 'copying', busy: status === 'copying' }}
          disabled={status === 'copying'}
          onPress={copy}
          style={({ pressed }) => [styles.copyButton, pressed || status === 'copying' ? styles.pressed : undefined]}
        >
          <SmallCopy color={theme.colors.textSecondary} />
        </Pressable>
      </View>
      {status === 'copied' || status === 'error' ? (
        <Text
          accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
          style={[
            styles.copyFeedback,
            isHash ? styles.copyFeedbackEnd : undefined,
            status === 'error' ? styles.copyError : undefined,
          ]}
        >
          {messages[status]}
        </Text>
      ) : null}
    </View>
  );
}
