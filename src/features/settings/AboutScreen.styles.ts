import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    hero: { alignItems: 'center', paddingHorizontal: 16, paddingTop: 28, paddingBottom: 20, gap: 8 },
    logo: { width: 72, height: 72, borderRadius: 16, marginBottom: 8, overflow: 'hidden' },
    appName: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.84, color: theme.colors.textPrimary, textAlign: 'center' },
    tagline: { fontSize: 14, lineHeight: 20, color: theme.colors.textSecondary, textAlign: 'center' },
  });
}
