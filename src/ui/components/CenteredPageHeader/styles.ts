import { StyleSheet } from 'react-native';
import { headerControlStyles } from './headerControlStyles';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    ...headerControlStyles(theme),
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
    backGlyph: { fontSize: 36, lineHeight: 40, color: theme.colors.textPrimary },
    alignStart: { alignItems: 'flex-start' },
    alignEnd: { alignItems: 'flex-end' },
    side: { width: 72, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    inlineActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
    compactHeader: { paddingHorizontal: theme.spacing.md },
    compactSide: { width: 44, minHeight: 44, justifyContent: 'center' },
    compactTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
    action: { alignItems: 'flex-end' },
    iconAnchor: { alignItems: 'center', justifyContent: 'center' },
    iconFeedback: { position: 'absolute', width: 36, height: 36, borderRadius: theme.radii.md },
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
