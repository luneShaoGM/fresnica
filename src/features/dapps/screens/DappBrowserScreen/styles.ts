import { StyleSheet } from 'react-native';
import { headerControlStyles } from '@ui/components/CenteredPageHeader/headerControlStyles';
import type { AppTheme } from '../../../../ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    ...headerControlStyles(theme),
    root: { flex: 1, backgroundColor: theme.colors.background },
    header: {
      paddingHorizontal: 10,
      paddingVertical: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: theme.colors.surface,
    },
    headerStacked: { flexDirection: 'column', alignItems: 'stretch' },
    identity: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
    identityStacked: { flex: 0 },
    identityText: { flex: 1, minWidth: 0 },
    title: { fontSize: 12, color: theme.colors.textSecondary },
    tools: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    toolsStacked: { justifyContent: 'flex-end', flexWrap: 'wrap' },
    networkTool: { flexDirection: 'row', gap: 3 },
    networkDot: { width: 7, height: 7, borderRadius: 4 },
    mainnetDot: { backgroundColor: theme.colors.positive },
    testnetDot: { backgroundColor: theme.colors.warning },
    toolDisabled: { opacity: 0.35 },
    browser: { flex: 1 },
    menuOverlay: { ...StyleSheet.absoluteFill, zIndex: 1, alignItems: 'flex-end' },
    menuBackdrop: { ...StyleSheet.absoluteFill },
    menu: {
      flexGrow: 0,
      width: '90%',
      maxWidth: 360,
      maxHeight: '90%',
      marginEnd: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    menuContent: { padding: 12, gap: 8 },
    origin: { fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary },
    heading: { fontSize: 17, fontWeight: '700', color: theme.colors.textPrimary },
    notice: { fontSize: 12, lineHeight: 18, color: theme.colors.textSecondary, padding: 8 },
    permission: {
      padding: 16,
      gap: 12,
      backgroundColor: theme.colors.surface,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    recovery: { flexGrow: 0, maxHeight: '40%' },
    recoveryValue: { color: theme.colors.textPrimary, fontSize: 13 },
    error: { color: theme.colors.textSecondary, padding: 18 },
  });
}
