import type { AppTheme } from '@ui/theme';

export function publicAddressField(theme: AppTheme) {
  return {
    frame: {
      backgroundColor: theme.colors.background,
      borderColor: theme.colors.border,
      borderRadius: 14,
      borderWidth: 1,
      padding: 14,
    },
    value: {
      fontSize: 13,
      lineHeight: 21,
      fontWeight: '500' as const,
      color: theme.colors.textPrimary,
      writingDirection: 'ltr' as const,
    },
  };
}
