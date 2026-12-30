import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { createTransactionDetailsStyles } from './styles';
import { ReviewDetails } from '../ReviewDetails/ReviewDetails';

// Receipt availability, not an inferred charged amount. A rejected or indexed
// historical result can lack fee evidence; a pending result is unconfirmed.
export function transactionFeeUnavailableKey(status: string): string {
  return ['pending', 'submitting', 'uncertain', 'unconfirmed'].includes(status)
    ? 'activity.detail.status.unconfirmed' : 'transaction.result.feeUnavailable';
}

// Fixed post-action module order. Callers provide only the evidence they
// actually have; no role, amount, or technical value is invented here.
export function orderedPostActionDetails<T>({ business = [], context = [], identifiers = [] }: Readonly<{
  business?: readonly T[];
  context?: readonly T[];
  identifiers?: readonly T[];
}>): readonly T[] {
  return [...business, ...context, ...identifiers];
}

function flattenRows(rows: React.ReactNode): React.ReactNode[] {
  return React.Children.toArray(rows).flatMap(row => React.isValidElement<{ children?: React.ReactNode }>(row) && row.type === React.Fragment
    ? flattenRows(row.props.children) : [row]);
}

// The surrounding box owns dividers. No child draws a bottom border, and
// fragments/conditional rows cannot produce a stray divider after the last row.
export function TransactionDetailsRows({ rows }: Readonly<{ rows: React.ReactNode }>) {
  const styles = useThemedStyles(createTransactionDetailsStyles);
  return <>{flattenRows(rows).map((row, index) => <View key={index} style={index > 0 ? styles.rowDivider : undefined}>{row}</View>)}</>;
}

export function TransactionDetailsSection({ label, rows, children, divided = false }: React.PropsWithChildren<{
  label?: string;
  divided?: boolean;
  rows: React.ReactNode;
}>) {
  const styles = useThemedStyles(createTransactionDetailsStyles);
  const content = (
    <>
      {rows ? <View style={styles.card}>{divided ? <TransactionDetailsRows rows={rows} /> : rows}</View> : null}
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
