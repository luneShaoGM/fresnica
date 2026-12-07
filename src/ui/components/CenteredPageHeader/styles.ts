import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    header: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: theme.spacing.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
    },
    contentAligned: { paddingHorizontal: theme.spacing.lg },
    alignStart: { alignItems: 'flex-start' },
    alignEnd: { alignItems: 'flex-end' },
    edgeAction: { minWidth: 44, alignItems: 'flex-end' },
    side: { width: 72, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    backGlyph: { fontSize: 36, lineHeight: 40, color: theme.colors.textPrimary },
    action: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    actionText: { ...theme.typography.caption, color: theme.colors.textPrimary, textAlign: 'center' },
    title: {
      flex: 1,
      minWidth: 0,
      textAlign: 'center',
      fontSize: 18,
      lineHeight: 22,
      fontWeight: '800',
      color: theme.colors.textPrimary,
    },
  });
}
