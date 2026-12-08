import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      padding: theme.spacing.md,
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.surfaceMuted,
    },
    body: { flex: 1, minWidth: 0, gap: theme.spacing.xs },
    label: { ...theme.typography.caption, color: theme.colors.textSecondary },
    amount: { ...theme.typography.title, color: theme.colors.textPrimary },
    centered: { alignItems: 'center', gap: theme.spacing.xs, paddingVertical: theme.spacing.md },
    compactCentered: { gap: 4, paddingVertical: 0 },
    centeredAmountRow: {
      maxWidth: '100%',
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    centeredAmount: {
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
      fontSize: 30,
      lineHeight: 38,
      fontWeight: '700',
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
      color: theme.colors.textPrimary,
    },
    compactCenteredAmount: { fontSize: 27, lineHeight: 36 },
    centeredCode: { ...theme.typography.label, color: theme.colors.textSecondary },
    centeredIssuer: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      maxWidth: '100%',
    },
    issuer: { ...theme.typography.caption, color: theme.colors.textSecondary },
  });
}
