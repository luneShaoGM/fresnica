import React from 'react';
import { AccountAvatar } from '../../contacts/AccountAvatar';
import { Pressable, Text, View } from 'react-native';

import { useLocalization } from '../../../locale';
import { SmallChevron } from '@ui/components/SmallIcons';
import { useAppTheme, useThemedStyles } from '@ui/theme';

import { createStyles } from '../styles';

type Props = Readonly<{
  label: string;
  maskedAddress?: string;
  address?: string;
  active?: boolean;
  isReadOnly: boolean;
  pickerVisible: boolean;
  onOpenAccountPicker: () => void;
}>;

export function AccountSummary({
  label,
  maskedAddress,
  address,
  active = true,
  isReadOnly,
  pickerVisible,
  onOpenAccountPicker,
}: Props) {
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const { t } = useLocalization();
  const readOnlyLabel = isReadOnly ? t('accounts.access.readOnly') : undefined;
  return (
    <Pressable
      accessibilityHint={t('home.account.switchHint')}
      accessibilityLabel={[label, readOnlyLabel].filter(Boolean).join(', ')}
      accessibilityRole="button"
      accessibilityState={{ expanded: pickerVisible }}
      onPress={onOpenAccountPicker}
      style={({ pressed }) => [styles.accountSwitchContainer, pressed ? styles.pressed : undefined]}
    >
      {address ? <AccountAvatar address={address} active={active} size={38} /> : null}
      <View style={styles.accountTextBlock}>
        <View style={styles.accountNameRow}>
          <Text numberOfLines={1} style={styles.accountLabel}>
            {label}
          </Text>
          {readOnlyLabel ? <Text style={styles.accountKindBadge}>{readOnlyLabel}</Text> : null}
        </View>
        {maskedAddress ? (
          <Text numberOfLines={1} selectable style={styles.accountAddress}>
            {maskedAddress}
          </Text>
        ) : null}
      </View>
      <SmallChevron color={theme.colors.textSecondary} up={pickerVisible} />
    </Pressable>
  );
}
