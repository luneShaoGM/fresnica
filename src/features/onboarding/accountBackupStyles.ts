import { StyleSheet } from 'react-native';

import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import type { AppTheme } from '@ui/theme';

export function createAccountBackupStyles(theme: AppTheme) {
  return StyleSheet.create({
    inset: { marginHorizontal: 16 },
    noInset: { marginHorizontal: 0 },
    card: { ...surfaceGroupChrome(theme).card, padding: 12, gap: 12 },
    phraseCard: { ...surfaceGroupChrome(theme).card },
    formInput: {
      minHeight: 48,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.background,
      fontSize: 14,
    },
    formLabel: { color: theme.colors.textSecondary },
    action: { minHeight: 48, borderRadius: 12 },
    exitForm: { gap: 12 },
  });
}
