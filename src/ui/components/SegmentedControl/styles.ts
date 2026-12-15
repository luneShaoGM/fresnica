import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    track: {
      flexDirection: 'row',
      gap: 4,
      padding: 4,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    option: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      paddingVertical: 8,
      paddingHorizontal: 8,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    selected: { backgroundColor: theme.colors.actionPrimarySubtle },
    label: {
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 17,
      color: theme.colors.textSecondary,
      fontWeight: '500',
    },
    selectedLabel: { color: theme.colors.textPrimary },
    pressed: { opacity: 0.7 },
  });
}
