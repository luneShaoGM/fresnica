import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    value: { minWidth: 0, flexShrink: 1, maxWidth: '100%', gap: theme.spacing.xs },
    rowValue: { flex: 1, alignItems: 'flex-end' },
    toggle: { minHeight: 36, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
    preview: { flex: 0, flexShrink: 1, minWidth: 0 },
    details: { gap: theme.spacing.sm },
    detailsCard: { gap: theme.spacing.sm },
    cardToggle: { backgroundColor: 'transparent', paddingHorizontal: 0, borderRadius: 0 },
    cardToggleExpanded: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.separatorSubtle,
      paddingBottom: theme.spacing.sm,
    },
    cardContent: {
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      backgroundColor: theme.colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      borderRadius: theme.radii.md,
    },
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
    dividedRow: { paddingVertical: theme.spacing.sm },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.separatorSubtle },
    staticHeading: {
      ...theme.typography.label,
      color: theme.colors.textPrimary,
      paddingVertical: theme.spacing.sm,
    },
    content: { gap: theme.spacing.sm },
  });
}
