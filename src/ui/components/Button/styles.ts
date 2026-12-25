import {StyleSheet} from 'react-native';

import type {AppTheme} from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    base: {
      minHeight: 52,
      borderRadius: theme.radii.md,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.md,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
    },
    compact: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8 },
    compactText: { fontSize: 12, lineHeight: 18 },
    primary: {
      backgroundColor: theme.colors.actionPrimary,
      borderColor: theme.colors.actionPrimary,
    },
    secondary: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
    },
    ghost: {
      backgroundColor: 'transparent',
      borderColor: theme.colors.textPrimary,
    },
    pressed: {
      opacity: 0.82,
    },
    loading: { flexDirection: 'row', gap: theme.spacing.sm },
    disabled: {
      opacity: 0.45,
    },
    text: {
      ...theme.typography.button,
    },
    primaryText: {
      color: theme.colors.onActionPrimary,
    },
    secondaryText: {
      color: theme.colors.textPrimary,
    },
    ghostText: {
      color: theme.colors.textPrimary,
    },
  });
}
