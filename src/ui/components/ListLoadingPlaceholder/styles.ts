import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  const shape = { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.pill };
  return StyleSheet.create({
    container: { alignSelf: 'stretch', gap: theme.spacing.xs, paddingVertical: theme.spacing.sm },
    title: { ...theme.typography.label, color: theme.colors.textPrimary },
    message: { ...theme.typography.caption, color: theme.colors.textSecondary },
    row: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
      gap: theme.spacing.sm,
    },
    icon: { ...shape, width: 32, height: 32 },
    lines: { flex: 1, gap: theme.spacing.xs },
    primaryLine: { ...shape, width: '58%', height: 10 },
    secondaryLine: { ...shape, width: '38%', height: 8 },
    value: { ...shape, width: '18%', height: 10 },
  });
}
