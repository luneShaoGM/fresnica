import { StyleSheet } from 'react-native';
import { headerControlStyles } from '@ui/components/CenteredPageHeader/headerControlStyles';

import type { AppTheme } from '../../../../ui/theme';

export function createStyles(theme: AppTheme) {
  const iconLayout = {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  const initialsTypography = { fontSize: 11, fontWeight: '800' } as const;
  const styles = StyleSheet.create({
    ...headerControlStyles(theme),
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    scrollContent: { flexGrow: 1 },
    content: {
      paddingHorizontal: 18,
      paddingTop: 8,
      paddingBottom: theme.spacing.sm,
    },
    header: {
      minHeight: 54,
      gap: theme.spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: {
      flex: 1,
      minWidth: 0,
      fontSize: 28,
      lineHeight: 34,
      fontWeight: '800',
      color: theme.colors.textPrimary,
      letterSpacing: -0.6,
    },
    headerActions: {
      flexDirection: 'row',
      gap: 8,
    },
    headerIcon: {
      flexShrink: 0,
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    headerGlyph: {
      fontSize: 18,
      color: theme.colors.surfaceStrong,
      fontWeight: '700',
    },
    sheetScroll: { flex: 1, minHeight: 0 },
    sheetHeaderTitle: { flex: 1, minWidth: 0 },
    urlSheet: {
      paddingHorizontal: 18,
      paddingTop: 8,
      paddingBottom: 24,
      gap: 14,
    },
    urlSheetHeader: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    websiteSection: {
      gap: 9,
      paddingVertical: 12,
    },
    recentRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
    },
    recentLink: { flex: 1, minWidth: 0 },
    recentRemove: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.sm,
      maxWidth: '38%',
    },
    recentRemoveText: { ...theme.typography.label, color: theme.colors.negativeStrong },
    websiteWarning: {
      fontSize: 16,
      lineHeight: 22,
      color: theme.colors.negativeStrong,
      fontWeight: '700',
    },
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
    segment: {
      minHeight: 42,
      borderRadius: 10,
      backgroundColor: theme.colors.surfaceMuted,
      padding: 3,
      flexDirection: 'row',
      marginBottom: 12,
    },
    segmentButton: {
      flex: 1,
      minWidth: 0,
      paddingHorizontal: theme.spacing.xs,
      paddingVertical: theme.spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 8,
    },
    segmentButtonSelected: {
      backgroundColor: theme.colors.surface,
    },
    segmentText: {
      textAlign: 'center',
      fontSize: 13,
      color: theme.colors.textSecondary,
      fontWeight: '600',
    },
    segmentTextSelected: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    categoryRow: {
      marginTop: 12,
    },
    categories: {
      gap: 8,
      paddingBottom: 8,
    },
    sectionTitle: {
      fontSize: 17,
      lineHeight: 21,
      fontWeight: '800',
      color: theme.colors.textPrimary,
      paddingTop: 17,
      paddingBottom: 8,
    },
    appRow: {
      minHeight: 76,
      paddingVertical: theme.spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
    },
    appRowDisabled: {
      opacity: 0.62,
    },
    appIcon: { ...iconLayout, backgroundColor: theme.colors.surfaceStrong },
    appInitials: { ...initialsTypography, color: theme.colors.onSurfaceStrong },
    listIconFallback: { ...iconLayout, backgroundColor: theme.colors.surfaceMuted },
    listIconArtwork: { ...iconLayout, backgroundColor: 'transparent' },
    listIconInitials: { ...initialsTypography, color: theme.colors.textPrimary },
    appIdentity: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    appTitle: {
      fontSize: 14,
      lineHeight: 18,
      fontWeight: '800',
      color: theme.colors.textPrimary,
    },
    appSubtitle: {
      fontSize: 11,
      lineHeight: 15,
      color: theme.colors.textSecondary,
    },
    aboutButton: {
      minWidth: 56,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: 10,
    },
    aboutText: {
      fontSize: 10,
      color: theme.colors.textSecondary,
      fontWeight: '700',
    },
    emptyCatalog: {
      minHeight: 104,
      borderRadius: 12,
      backgroundColor: theme.colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 20,
      paddingVertical: 14,
      gap: 7,
    },
    emptyIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surface,
    },
    emptyGlyph: {
      fontSize: 17,
      color: theme.colors.textTertiary,
    },
    emptyText: {
      fontSize: 11,
      lineHeight: 16,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
  });
  return {
    ...styles,
    listIcon: {
      appIcon: styles.listIconFallback,
      appArtwork: styles.listIconArtwork,
      appInitials: styles.listIconInitials,
    },
  };
}
