import { StyleSheet } from 'react-native';
import { headerControlStyles } from '@ui/components/CenteredPageHeader/headerControlStyles';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    ...headerControlStyles(theme),
    subtleGlyph: { fontSize: 18, color: theme.colors.textSecondary },
    glyph: { fontSize: 22, color: theme.colors.textPrimary },
  });
}
