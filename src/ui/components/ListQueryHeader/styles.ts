import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    header: { gap: theme.spacing.sm },
    field: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingLeft: 12,
      paddingRight: 2,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      borderRadius: 12,
      backgroundColor: theme.colors.surface,
    },
    focused: { borderColor: theme.colors.actionPrimary },
    disabled: { opacity: 0.55 },
    glyph: { color: theme.colors.textSecondary },
    input: {
      ...theme.typography.body,
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      paddingVertical: theme.spacing.xs,
      paddingRight: 8,
      color: theme.colors.textPrimary,
    },
    clear: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radii.md },
    pressed: { backgroundColor: theme.colors.surfaceMuted },
  });
}
