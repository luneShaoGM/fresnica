import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    content: {
      paddingHorizontal: theme.spacing.md,
      paddingTop: 5,
      paddingBottom: theme.spacing.sm,
    },
    group: { marginBottom: theme.spacing.md },
    icon: {
      width: 39,
      height: 39,
      borderRadius: 12,
      backgroundColor: theme.colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconColor: { color: theme.colors.textSecondary },
  });
}
