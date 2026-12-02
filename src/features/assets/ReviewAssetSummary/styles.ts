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
    issuer: { ...theme.typography.caption, color: theme.colors.textSecondary },
  });
}
