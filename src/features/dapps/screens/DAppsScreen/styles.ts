import { StyleSheet } from 'react-native';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';

import { createDappApprovalStyles } from '../../dappApprovalStyles';

import type { AppTheme } from '../../../../ui/theme';
import { createDappListStyles, dappListIconLayout, dappListInitialsTypography } from '../../dappListStyles';

export function createStyles(theme: AppTheme) {
  const groupChrome = surfaceGroupChrome(theme);
  const styles = StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    scrollContent: { flexGrow: 1 },
    content: {
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: theme.spacing.sm,
    },
    sheetScroll: { flex: 1, minHeight: 0 },
    urlEntryScroll: { flexGrow: 0, flexShrink: 1 },
    urlEntryContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, gap: 12 },
    urlEntryField: { minHeight: 48, marginBottom: 0, paddingRight: 4 },
    sheetHeaderTitle: { flex: 1, minWidth: 0 },
    urlApprovalContent: createDappApprovalStyles(theme).content,
    urlSheet: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.sm,
      paddingBottom: 24,
      gap: 14,
    },
    urlSheetHeader: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionSearch: { marginBottom: 12 },
    recentRecovery: { gap: 9, paddingBottom: 12 },
    websiteOrigin: {
      color: theme.colors.textPrimary,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '700',
    },
    websiteDetail: {
      color: theme.colors.textSecondary,
      fontSize: 13,
      lineHeight: 19,
    },
    websiteError: {
      color: theme.colors.negativeStrong,
      fontSize: 13,
      lineHeight: 19,
    },
    previewNotice: {
      color: theme.colors.textSecondary,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 8,
    },
    sectionControl: {
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: 6,
    },
    searchField: {
      minHeight: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 12,
    },
    searchGlyph: { color: theme.colors.textSecondary },
    searchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 46,
      padding: 0,
      fontSize: 14,
      lineHeight: 21,
      color: theme.colors.textPrimary,
    },
    categories: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      paddingBottom: 20,
    },
    sectionTitle: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '700',
      color: theme.colors.textPrimary,
      paddingTop: 17,
      paddingBottom: 8,
    },
    sectionHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    viewAllAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
    popularGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
    popularCard: {
      ...groupChrome.row,
      ...groupChrome.first,
      ...groupChrome.last,
      width: '49%',
      minHeight: 72,
      padding: 8,
      gap: 8,
      flexDirection: 'row',
      alignItems: 'center',
    },
    appIcon: { ...dappListIconLayout, backgroundColor: theme.colors.surfaceStrong },
    appInitials: { ...dappListInitialsTypography, color: theme.colors.onSurfaceStrong },
    emptyCatalog: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
      paddingVertical: 32,
      gap: 12,
    },
    emptyGlyph: { color: theme.colors.actionPrimary },
    emptyText: {
      fontSize: 14,
      lineHeight: 22,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
  });
  return { ...createDappListStyles(theme), ...styles };
}
