import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    value: { minWidth: 0, flexShrink: 1, maxWidth: '100%', gap: theme.spacing.xs },
    rowValue: { flex: 1, alignItems: 'flex-end' },
    toggle: { minHeight: 36, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
    preview: { flex: 0, flexShrink: 1, minWidth: 0 },
    details: { gap: theme.spacing.sm },
    detailsToggle: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.sm,
      borderRadius: theme.radii.sm,
      backgroundColor: theme.colors.surfaceMuted,
    },
    detailsLabel: { ...theme.typography.label, color: theme.colors.textSecondary, flexShrink: 1 },
    content: { gap: theme.spacing.sm },
  });
}
