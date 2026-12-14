import { Platform, StyleSheet } from 'react-native';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    privacyGroups: { gap: 16 },
    card: { ...surfaceGroupChrome(theme).card, overflow: 'hidden' },
    section: { marginTop: 16, marginBottom: 4, color: theme.colors.textPrimary, fontSize: 18, lineHeight: 24, fontWeight: '600' },
    note: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 20 },
    error: { color: theme.colors.negativeStrong, backgroundColor: theme.colors.negativeMuted, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.negative },
    consentScroll: { flexGrow: 0, flexShrink: 1 },
    consentContent: { paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
    disclosure: { padding: 12, borderLeftWidth: 3, borderColor: theme.colors.actionPrimary, backgroundColor: theme.colors.background, borderRadius: 12, color: theme.colors.textSecondary, fontSize: 13, lineHeight: 20 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    action: { flexGrow: 1, flexBasis: 116, minWidth: 100 },
    code: { minHeight: 120, padding: 12, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12, lineHeight: 20, color: theme.colors.textPrimary, backgroundColor: theme.colors.background, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, borderRadius: 12 },
  });
}
