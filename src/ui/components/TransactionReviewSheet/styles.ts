import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function reviewContentStyle(theme: AppTheme) {
  return { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.sm, gap: theme.spacing.sm };
}

export function reviewFooterStyle(theme: AppTheme) {
  return {
    paddingHorizontal: theme.spacing.md,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  };
}

export const styles = StyleSheet.create({ body: { flexShrink: 1 } });
