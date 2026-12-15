import { StyleSheet } from 'react-native';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    title: { ...theme.typography.title, color: theme.colors.textPrimary },
    content: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 22,
      gap: theme.spacing.sm,
    },
    dialogContent: { gap: theme.spacing.md },
    fill: { flex: 1, minHeight: 0 },
    section: { marginTop: 19, gap: 9 },
    card: surfaceGroupChrome(theme).card,
    privacyCard: { paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8, minHeight: 56, gap: 4 },
    preferenceCopy: { flex: 1, minWidth: 0, gap: 5 },
    quote: { paddingVertical: 12, gap: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
    disclosure: { fontSize: 12, lineHeight: 19, color: theme.colors.textSecondary },
    inlineContent: { paddingHorizontal: 14 },
    paletteSwatch: { width: 30, height: 30, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, borderRadius: 8 },
    logOutput: { minHeight: 120, padding: 12, fontFamily: 'monospace', fontSize: 12, lineHeight: 18, color: theme.colors.textPrimary, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12 },
    logActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    logAction: { flexGrow: 1, flexBasis: 120, minWidth: 100 },
    toggleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: theme.spacing.md },
    toggleTitle: { ...theme.typography.label, color: theme.colors.textPrimary, flexShrink: 1 },
    helper: { ...theme.typography.body, color: theme.colors.textSecondary, marginVertical: theme.spacing.sm },
    error: { ...theme.typography.body, color: theme.colors.negative },
    label: { ...theme.typography.caption, color: theme.colors.textSecondary },
  });
}
