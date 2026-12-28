import { StyleSheet } from 'react-native';

import { tokenAvatarSize } from '@ui/components/TokenFallbackAvatar/styles';
import { walletAvatarGeometry } from '@ui/components/WalletAvatarFrame/styles';
import type { AppTheme } from '@ui/theme';

export function createSendFormStyles(theme: AppTheme) {
  return StyleSheet.create({
    content: { paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xl },
    assetPicker: { maxWidth: '52%' },
    memoRow: { marginTop: theme.spacing.lg, paddingEnd: theme.spacing.md, gap: theme.spacing.sm },
    memoLabel: { ...theme.typography.label, color: theme.colors.textPrimary, marginEnd: 'auto' },
    memoPreview: { ...theme.typography.caption, color: theme.colors.textSecondary, flexShrink: 1 },
    payerField: { marginHorizontal: theme.spacing.lg },
    fromCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginHorizontal: theme.spacing.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radii.md,
      padding: theme.spacing.md,
    },
    payerPickerDisabled: { opacity: 0.6 },
    payerPickerAddress: { ...theme.typography.caption, color: theme.colors.textSecondary },
    sectionLabel: {
      ...theme.typography.label,
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.lg,
      paddingBottom: theme.spacing.sm,
      color: theme.colors.textPrimary,
    },
    fieldBox: {
      minHeight: 52,
      marginHorizontal: theme.spacing.lg,
      borderRadius: theme.radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      paddingStart: theme.spacing.md,
    },
    fieldInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 52,
      color: theme.colors.textPrimary,
      fontSize: 14,
      paddingVertical: theme.spacing.xs,
    },
    fieldHint: {
      ...theme.typography.caption,
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.xs,
      color: theme.colors.textSecondary,
    },
    recipientError: {
      ...theme.typography.caption,
      color: theme.colors.negativeStrong,
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.xs,
    },
    memoPicker: { marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.sm, marginBottom: theme.spacing.sm },
    amountBox: {
      marginHorizontal: theme.spacing.lg,
      borderRadius: theme.radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      padding: theme.spacing.md,
    },
    amountEntry: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, paddingBottom: theme.spacing.sm },
    amountInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      color: theme.colors.textPrimary,
      fontSize: 28,
      lineHeight: 36,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
      paddingVertical: theme.spacing.xs,
    },
    amountAvailability: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: theme.spacing.sm,
      rowGap: theme.spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.separatorSubtle,
      minHeight: 44,
      paddingTop: theme.spacing.xs,
    },
    availableLabel: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      flexShrink: 1,
      marginEnd: 'auto',
    },
    availableValue: {
      ...theme.typography.caption,
      color: theme.colors.textPrimary,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      textAlign: 'right',
      flexShrink: 1,
    },
    error: {
      marginHorizontal: theme.spacing.lg,
      marginTop: 16,
      borderRadius: 9,
      padding: 12,
      backgroundColor: theme.colors.negativeMuted,
      color: theme.colors.negativeStrong,
      fontSize: 11,
      lineHeight: 16,
    },
    bottomBar: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: 10,
      paddingBottom: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    reviewButton: {
      minHeight: 54,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: theme.radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimary,
    },
    reviewButtonDisabled: { opacity: 0.5 },
    reviewButtonText: { textAlign: 'center', fontSize: 15, color: theme.colors.onActionPrimary, fontWeight: '800' },
    pressed: { opacity: 0.68 },
  });
}

export function createSendReviewStyles(theme: AppTheme) {
  return StyleSheet.create({
    content: { paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.xl },
    summaryHero: { paddingVertical: theme.spacing.sm },
    participants: { gap: theme.spacing.xs, marginBottom: theme.spacing.md },
    rows: {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      paddingHorizontal: theme.spacing.md,
      marginBottom: theme.spacing.sm,
    },
    reviewRow: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    label: { maxWidth: '40%', flexShrink: 1, ...theme.typography.caption, color: theme.colors.textSecondary },
    value: {
      flex: 1,
      minWidth: 0,
      ...theme.typography.label,
      color: theme.colors.textPrimary,
      textAlign: 'right',
    },
    mono: { ...theme.typography.caption, color: theme.colors.textSecondary },
    error: {
      marginTop: 14,
      borderRadius: 9,
      padding: 12,
      backgroundColor: theme.colors.negativeMuted,
      color: theme.colors.negativeStrong,
      fontSize: 11,
      lineHeight: 16,
    },
    bottomBar: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: 10,
      paddingBottom: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
  });
}

export function createSendStatusStyles(theme: AppTheme) {
  return StyleSheet.create({
    payerPicker: { alignSelf: 'stretch' },
    messageBody: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 34,
      paddingVertical: 24,
      gap: 10,
    },
    messageText: { fontSize: 12, lineHeight: 18, color: theme.colors.textSecondary, textAlign: 'center' },
  });
}

export function createSendSkeletonStyles(theme: AppTheme) {
  return StyleSheet.create({
    wallet: { width: theme.spacing.lg, aspectRatio: 1 },
    tokenIcon: walletAvatarGeometry(tokenAvatarSize(false), theme.radii.lg),
    accountName: { width: '32%', height: theme.typography.label.fontSize },
    detailLine: { width: '45%', height: theme.typography.caption.fontSize },
    amountRow: { minHeight: 48, justifyContent: 'space-between' },
    amount: { width: '22%', height: theme.typography.title.fontSize },
    currency: { width: '12%', height: theme.typography.label.fontSize },
  });
}
