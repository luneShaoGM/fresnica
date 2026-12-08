import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export const activityAvatarSize = 40;
// Match the previous 40pt × 0.55 badge inside its original 32pt footprint.
const activityPairBadgeSize = 22;
const activityPairInset = (activityAvatarSize - 32) / 2;
const activityPairRing = StyleSheet.hairlineWidth;
export const activityPairIconSize = activityPairBadgeSize - 2 * activityPairRing;

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    header: {
      minHeight: 64,
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerIdentity: {
      flex: 1,
      paddingRight: theme.spacing.md,
    },
    title: {
      ...theme.typography.title,
      color: theme.colors.textPrimary,
    },
    accountCaption: {
      ...theme.typography.caption,
      color: theme.colors.textTertiary,
      marginTop: theme.spacing.xs,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: theme.radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    headerButtonText: {
      fontSize: 20,
      lineHeight: 24,
      fontWeight: '700',
      color: theme.colors.surfaceStrong,
    },
    controls: {
      paddingBottom: theme.spacing.sm,
    },
    sheetHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.md,
    },
    sheetLink: { ...theme.typography.label, color: theme.colors.actionPrimaryPressed },
    sheetTitle: { flex: 1, ...theme.typography.sectionTitle, color: theme.colors.textPrimary },
    sheetContent: { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.md, gap: theme.spacing.sm },
    sheetSection: { ...theme.typography.label, color: theme.colors.textSecondary, marginTop: theme.spacing.md },
    sheetFooter: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm },
    filterOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
    activeFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs, paddingTop: theme.spacing.sm },
    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 52,
      paddingVertical: theme.spacing.sm,
      gap: theme.spacing.md,
    },
    settingCopy: { flex: 1, minWidth: 0, gap: theme.spacing.xs },
    settingTitle: { ...theme.typography.body, color: theme.colors.textPrimary },
    settingHint: { ...theme.typography.caption, color: theme.colors.textSecondary },
    issuer: { ...theme.typography.caption, color: theme.colors.textSecondary, flexShrink: 1 },
    avatarFrame: {
      width: activityAvatarSize,
      height: activityAvatarSize,
      borderRadius: activityAvatarSize / 2,
      flexShrink: 0,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    assetFrame: { width: activityAvatarSize, height: activityAvatarSize, borderRadius: activityAvatarSize / 2, overflow: 'hidden', flexShrink: 0 },
    assetPair: { width: activityAvatarSize, height: activityAvatarSize, flexShrink: 0 },
    pairLayer: {
      position: 'absolute',
      width: activityPairBadgeSize,
      height: activityPairBadgeSize,
      borderRadius: activityPairBadgeSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: activityPairRing,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.background,
      overflow: 'hidden',
    },
    pairFirst: { top: activityPairInset, left: activityPairInset },
    pairSecond: { bottom: activityPairInset, right: activityPairInset },
    captionIcon: { width: 10, height: 10 },
    captionIconScale: { position: 'absolute', width: 16, height: 16, top: -3, left: -3, transform: [{ scale: 0.625 }] },
    assetVisibilityPanel: {
      paddingVertical: theme.spacing.sm,
      gap: theme.spacing.xs,
    },
    filters: {
      gap: theme.spacing.sm,
      paddingTop: theme.spacing.sm,
      paddingRight: theme.spacing.md,
    },
    filterChip: {
      minHeight: 44,
      maxWidth: '100%',
      borderRadius: theme.radii.pill,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.xs,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    filterText: {
      ...theme.typography.caption,
      fontWeight: '700',
      color: theme.colors.textSecondary,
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
      minHeight: 64,
      padding: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderBottomWidth: 1,
    },
    activityRowFirst: {
      borderTopWidth: 1,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
    },
    activityRowLast: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
    operationIcon: {
      width: activityAvatarSize,
      height: activityAvatarSize,
      borderRadius: activityAvatarSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    operationGlyph: { color: theme.colors.textSecondary },
    activitySubject: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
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
      color: theme.colors.textTertiary,
      textAlign: 'right',
    },
    activityAmount: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: theme.colors.textSecondary,
      fontVariant: ['tabular-nums'],
      textAlign: 'right',
    },
    amountPositive: {
      color: theme.colors.incoming,
    },
    amountNegative: {
      color: theme.colors.negativeStrong,
    },
    statePanel: {
      minHeight: 280,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.xl,
      gap: theme.spacing.sm,
    },
    emptyIcon: {
      width: 56,
      height: 56,
      borderRadius: theme.radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    emptyGlyph: {
      fontSize: 26,
      color: theme.colors.textTertiary,
    },
    stateTitle: {
      ...theme.typography.sectionTitle,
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
