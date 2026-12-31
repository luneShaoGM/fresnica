import { compactAccountCardGeometry } from '@ui/components/AccountIdentityCard/styles';
import { reviewContentStyle, reviewFooterStyle } from '@ui/components/TransactionReviewSheet/styles';
import { StyleSheet } from 'react-native';

import type { AppTheme } from '../../../../ui/theme';

export function createConnectSheetStyles(theme: AppTheme) {
  return StyleSheet.create({
    reviewBody: reviewContentStyle(theme),
    reviewFooter: reviewFooterStyle(theme),
    scroll: { flex: 1, minHeight: 0 },
    passphraseScroll: { flexShrink: 1, minHeight: 0 },
    sheet: { paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.md, gap: theme.spacing.md },
    title: { ...theme.typography.sectionTitle, color: theme.colors.textPrimary, flex: 1, textAlign: 'center' },
    origin: { ...theme.typography.caption, color: theme.colors.textSecondary, maxWidth: '100%' },
    message: { ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center' },
    connectAccountCard: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    connectAccount: {
      flexDirection: 'row',
      alignItems: 'center',
      ...compactAccountCardGeometry(theme),
    },
    connectManageHint: { ...theme.typography.caption, color: theme.colors.textSecondary, textAlign: 'center' },
    connectNetwork: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
    },
    card: {
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
    },
    cardLabel: { ...theme.typography.caption, color: theme.colors.textSecondary, maxWidth: '40%', flexShrink: 1 },
    cardValue: { ...theme.typography.label, color: theme.colors.textPrimary, flexShrink: 1 },
    memoWarning: {
      gap: theme.spacing.xs,
      borderColor: theme.colors.negativeStrong,
      borderWidth: 1,
      borderRadius: theme.radii.md,
      padding: theme.spacing.sm,
    },
    memoWarningText: { ...theme.typography.label, color: theme.colors.negativeStrong },
    hint: { ...theme.typography.caption, color: theme.colors.textTertiary, textAlign: 'center' },
    actions: { flexDirection: 'row', gap: theme.spacing.sm },
    continueAction: { flex: 1, minWidth: 0 },
    action: {
      flex: 1,
      minWidth: 0,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.sm,
      minHeight: 48,
      borderRadius: theme.radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimary,
    },
    allowOnce: { backgroundColor: 'transparent' },
    allowOnceText: { color: theme.colors.textSecondary },
    secondary: { backgroundColor: theme.colors.surfaceStrong },
    secondaryText: { color: theme.colors.onSurfaceStrong },
    actionText: { ...theme.typography.button, color: theme.colors.onActionPrimary, textAlign: 'center' },
  });
}
