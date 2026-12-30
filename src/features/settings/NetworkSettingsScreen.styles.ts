import { Platform, StyleSheet } from 'react-native';

import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import type { AppTheme } from '@ui/theme';
import { networkNodeActionGeometry } from './NetworkNodeRow.styles';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    content: { paddingBottom: 24 },
    sectionLabel: { fontSize: 18, lineHeight: 24, fontWeight: '600', color: theme.colors.textPrimary },
    flex: { flex: 1, minWidth: 0 },
    mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
    infoRow: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      gap: 16,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
    },
    infoLabel: { fontSize: 13, lineHeight: 17, color: theme.colors.textPrimary, fontWeight: '600' },
    infoValue: { flex: 1, fontSize: 11, lineHeight: 15, color: theme.colors.textSecondary, textAlign: 'right' },
    nodeSection: {
      marginHorizontal: 18,
      marginTop: 18,
      padding: 15,
      gap: 8,
      borderRadius: 12,
      backgroundColor: theme.colors.surfaceMuted,
    },
    nodeList: { gap: 16, paddingHorizontal: 16, paddingTop: 12 },
    nodeCard: { ...surfaceGroupChrome(theme).card, overflow: 'hidden' },
    retainedNotice: { paddingHorizontal: 12, paddingBottom: 12 },
    listNotice: { gap: theme.spacing.sm },
    listSectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: 12,
      minHeight: 52,
      borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.border,
    },
    listNetworkDot: { width: 8, height: 8, borderRadius: 4 },
    mainnetDot: { backgroundColor: theme.colors.positive },
    testnetDot: { backgroundColor: theme.colors.warning },
    lastRow: { borderBottomWidth: 0 },
    healthHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    neutralDot: { backgroundColor: theme.colors.textSecondary },
    nodeIconButton: networkNodeActionGeometry,
    nodeIcon: { color: theme.colors.textSecondary },
    compactHealth: { gap: theme.spacing.xs },
    nodeTitle: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: theme.colors.textPrimary },
    nodeEndpoint: { ...theme.typography.body, fontWeight: '600', color: theme.colors.textPrimary },
    nodeStatus: { fontSize: 13, lineHeight: 19, fontWeight: '600', color: theme.colors.textSecondary },
    notice: {
      marginHorizontal: 16,
      marginTop: 16,
      borderRadius: 12,
      backgroundColor: theme.colors.surfaceMuted,
      padding: 15,
      gap: 5,
    },
    noticeTitle: { fontSize: 13, lineHeight: 17, color: theme.colors.secondary, fontWeight: '800' },
    noticeText: { fontSize: 11, lineHeight: 16, color: theme.colors.textSecondary },
  });
}
