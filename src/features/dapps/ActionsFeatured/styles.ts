import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';
export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    section: { gap: 6 },
    header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    heading: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: '600', color: theme.colors.textSecondary },
    list: { gap: 8 },
    item: { minWidth: 0, minHeight: 56, alignItems: 'center', gap: 4, paddingVertical: 4 },
    pressed: { opacity: 0.68 },
    title: {
      width: '100%', textAlign: 'center', fontSize: 11, lineHeight: 15, fontWeight: '500', color: theme.colors.textPrimary,
    },
    origin: {
      width: '100%', textAlign: 'center', fontSize: 11, lineHeight: 15, color: theme.colors.textSecondary,
    },
    appIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimarySubtle,
    },
    appArtwork: { width: 40, height: 40, borderRadius: 12, overflow: 'hidden' },
    appInitials: { fontSize: 18, lineHeight: 22, fontWeight: '600', color: theme.colors.onActionPrimarySubtle },
  });
}
