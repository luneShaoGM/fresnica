import React, { useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { AppIcon } from '@ui/components/AppIcon';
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
  kind?: 'address' | 'transaction-hash' | 'order-id' | 'identifier';
  appearance?: 'interface-flow';
  buttonOnly?: boolean;
  iconOnly?: boolean;
  expandableAddress?: boolean;
  compactInline?: boolean;
}>;

export function CopyAddressButton({
  address,
  copyPublicText,
  numberOfLines = 1,
  addressStyle,
  kind = 'address',
  fullHash = false,
  appearance,
  buttonOnly = false,
  iconOnly = false,
  expandableAddress = false,
  compactInline = false,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const feedback = useContext(FeedbackContext);
  const isHash = kind === 'transaction-hash';
  const interfaceFlow = appearance === 'interface-flow';
  const showFullHash = isHash && fullHash;
  const [expanded, setExpanded] = useState(false);
  const expandable = kind === 'address' && expandableAddress;
  const inline = expandable && compactInline;
  const compact = kind === 'address' && numberOfLines === 1 && !(expandable && expanded);
  const display = isHash && !showFullHash ? formatPublicIdentifier(address) : compact ? formatPublicAddress(address) : address;
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const copyKey = isHash ? 'activity.detail.hashCopy' : kind === 'order-id' ? 'market.copyOrderId' : kind === 'identifier' ? 'activity.detail.idCopy' : 'accounts.copy';
  const messages = { copied: t(copyKey + '.success'), error: t(copyKey + '.error') };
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
    if (Platform.OS === 'ios' || iconOnly) {
      AccessibilityInfo.announceForAccessibility(messages[result]);
    }
  };

  if (iconOnly) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(copyKey + '.action')}
        accessibilityHint={status === 'copied' || status === 'error' ? messages[status] : undefined}
        accessibilityState={{ disabled: status === 'copying', busy: status === 'copying' }}
        disabled={status === 'copying'}
        onPress={copy}
        style={({ pressed }) => [styles.copyButton, styles.copyButtonFlow, pressed && styles.pressed]}
      >
        <AppIcon
          name={status === 'copied' ? 'check' : status === 'error' ? 'warning' : 'copy'}
          size={18}
          color={status === 'error' ? theme.colors.negativeStrong : theme.colors.textSecondary}
        />
      </Pressable>
    );
  }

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
      <View style={[styles.copyAddressRow, showFullHash ? styles.copyAddressRowSpread : isHash ? styles.copyAddressRowEnd : undefined, interfaceFlow && styles.copyAddressRowFlow, inline && styles.copyAddressRowInline]}>
        {expandable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={address}
            accessibilityHint={t(expanded ? 'accounts.address.collapse' : 'accounts.address.expand')}
            hitSlop={inline ? { top: 10, bottom: 10 } : undefined}
            onPress={() => setExpanded(value => !value)}
            style={[!inline && styles.copyAddressTextFlow, styles.copyAddressText, styles.copyAddressExpand, inline && styles.copyAddressInlineText]}
          >
            <Text numberOfLines={expanded ? undefined : 1} style={[styles.address, addressStyle]}>{display}</Text>
          </Pressable>
        ) : (
          <Text
            numberOfLines={showFullHash ? undefined : numberOfLines}
            accessibilityLabel={display === address ? undefined : address}
            selectable={showFullHash || (!isHash && !compact)}
            style={[styles.address, styles.copyAddressText, interfaceFlow && styles.copyAddressTextFlow, addressStyle]}
          >
            {display}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(copyKey + '.action')}
          accessibilityState={{ disabled: status === 'copying', busy: status === 'copying' }}
          disabled={status === 'copying'}
          hitSlop={inline ? { top: 10, bottom: 10 } : undefined}
          onPress={copy}
          style={({ pressed }) => [styles.copyButton, interfaceFlow && styles.copyButtonFlow, inline && styles.copyAddressInlineButton, pressed || status === 'copying' ? styles.pressed : undefined]}
        >
          {interfaceFlow ? <AppIcon name="copy" size={inline ? 14 : 20} color={theme.colors.textSecondary} /> : <SmallCopy color={theme.colors.textSecondary} />}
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
