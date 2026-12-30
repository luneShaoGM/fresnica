import { StyleSheet } from 'react-native';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';

import type { AppTheme } from '@ui/theme';

export const activityAvatarSize = 40;

export function createStyles(theme: AppTheme) {
  const groupChrome = surfaceGroupChrome(theme);
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    controls: {
      paddingTop: 10,
      paddingBottom: 6,
    },
    sheetIndicator: { color: theme.colors.actionPrimaryPressed },
    sheetCheckbox: {
      width: 20,
      height: 20,
      borderWidth: 1,
      borderRadius: 4,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sheetCheckboxSelected: { backgroundColor: theme.colors.actionPrimarySubtle, borderColor: theme.colors.actionPrimary },
    sheetContent: { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.md, gap: theme.spacing.sm },
    sheetSection: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 12 },
    sheetFooter: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm },
    filterOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
    activeFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs, paddingTop: theme.spacing.sm },
    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      paddingVertical: 10,
      gap: 12,
    },
    settingCopy: { flex: 1, minWidth: 0, gap: theme.spacing.xs },
    settingTitle: { fontSize: 13, lineHeight: 19, color: theme.colors.textPrimary },
    settingHint: { ...theme.typography.caption, color: theme.colors.textSecondary },
    issuer: { ...theme.typography.caption, color: theme.colors.textSecondary, flexShrink: 1 },
    assetFrame: { width: activityAvatarSize, height: activityAvatarSize, flexShrink: 0 },
    captionIcon: { width: 10, height: 10 },
    captionIconScale: { position: 'absolute', width: 16, height: 16, top: -3, left: -3, transform: [{ scale: 0.625 }] },
    assetVisibilityPanel: {
      paddingVertical: theme.spacing.sm,
      gap: theme.spacing.xs,
    },
    filters: {
      gap: theme.spacing.sm,
    },
    listContent: {
      paddingHorizontal: 16,
      paddingBottom: theme.spacing.sm,
    },
    dateHeader: {
      ...theme.typography.caption,
      fontWeight: '700',
      color: theme.colors.textSecondary,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 22,
      marginBottom: 8,
    },
    activityRow: {
      ...groupChrome.row,
      minHeight: 64,
      padding: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    activityRowFirst: groupChrome.first,
    activityRowLast: groupChrome.last,
    operationGlyph: { color: theme.colors.textSecondary },
    activitySubject: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
    inlineCaption: { flexWrap: 'nowrap', maxWidth: '100%' },
    inlineAmount: { flexShrink: 1, minWidth: 0 },
    assetCaption: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: theme.spacing.xs,
    },
    activityIdentity: {
      minWidth: 0,
      flex: 1,
      gap: theme.spacing.xs,
      justifyContent: 'center',
    },
    activityTitle: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    activitySecondary: {
      fontSize: 11,
      lineHeight: 16,
      color: theme.colors.textSecondary,
    },
    activityTrailing: {
      maxWidth: '45%',
      minWidth: 72,
      alignItems: 'flex-end',
      justifyContent: 'center',
      gap: theme.spacing.xs,
    },
    activityAsset: {
      flexShrink: 1,
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      textAlign: 'right',
    },
    activityAmount: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: theme.colors.textPrimary,
      fontVariant: ['tabular-nums'],
      textAlign: 'right',
    },
    amountPositive: {
      color: theme.colors.positive,
    },
    amountNegative: {
      color: theme.colors.negativeStrong,
    },
    statePanel: {
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 35,
      gap: theme.spacing.sm,
    },
    stateTitle: {
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '700',
      color: theme.colors.textPrimary,
      textAlign: 'center',
    },
    stateMessage: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    cacheStatus: {
      marginTop: theme.spacing.sm,
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      gap: theme.spacing.xs,
    },
    cacheStatusTitle: {
      ...theme.typography.caption,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    cacheStatusMessage: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
    },
    cacheStatusTimestamp: {
      ...theme.typography.caption,
      color: theme.colors.textTertiary,
    },
    loadMoreButton: {
      minHeight: 52,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadMoreText: {
      ...theme.typography.caption,
      fontWeight: '700',
      color: theme.colors.actionPrimaryPressed,
    },
    loadMoreError: {
      ...theme.typography.caption,
      color: theme.colors.negative,
      textAlign: 'center',
      paddingVertical: theme.spacing.sm,
    },
    pressed: {
      opacity: 0.68,
    },
    disabled: {
      opacity: 0.56,
    },
  });
}
