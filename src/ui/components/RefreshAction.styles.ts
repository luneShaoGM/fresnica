import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    button: {
      width: 44,
      height: 44,
      borderRadius: theme.radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    subtleButton: { backgroundColor: 'transparent' },
    subtleGlyph: { fontSize: 18, color: theme.colors.textSecondary },
    glyph: { fontSize: 22, color: theme.colors.textPrimary },
  });
}
