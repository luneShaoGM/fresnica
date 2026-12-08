import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { createTransactionDetailsStyles } from './styles';
import { ReviewDetails } from '../ReviewDetails/ReviewDetails';

export function TransactionDetailsSection({ label, rows, children }: React.PropsWithChildren<{
  label?: string;
  rows: React.ReactNode;
}>) {
  const styles = useThemedStyles(createTransactionDetailsStyles);
  const content = (
    <>
      {rows ? <View style={styles.card}>{rows}</View> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </>
  );
  return label ? <ReviewDetails label={label} appearance="section">{content}</ReviewDetails> : content;
}

export function TransactionDetailField({ label, value, stacked = false }: Readonly<{
  label: string;
  value: string;
  stacked?: boolean;
}>) {
  const styles = useThemedStyles(createTransactionDetailsStyles);
  return (
    <View style={[styles.row, stacked && styles.stacked]}>
      <Text style={[styles.label, stacked && styles.fullWidth]}>{label}</Text>
      <Text selectable style={[styles.value, stacked && styles.stackedValue]}>{value}</Text>
    </View>
  );
}

export function TransactionDetailAction({ label, onPress, disabled = false, busy = false }: Readonly<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}>) {
  const styles = useThemedStyles(createTransactionDetailsStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, (pressed || disabled) && styles.muted]}
    >
      <Text style={styles.actionLabel} textBreakStrategy="simple">{label}</Text>
    </Pressable>
  );
}
