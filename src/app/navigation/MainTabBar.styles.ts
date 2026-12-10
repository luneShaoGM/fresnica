import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    nodeNotice: { alignItems: 'center', backgroundColor: theme.colors.surface, paddingBottom: theme.spacing.xs },
    syncNotice: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      backgroundColor: theme.colors.surface,
      padding: theme.spacing.sm,
      textAlign: 'center',
    },
    tabBar: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'stretch',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.xs,
      paddingTop: theme.spacing.xs,
      paddingBottom: theme.spacing.xs,
    },
    tab: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.xs,
    },
    tabText: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      fontWeight: '600',
      textAlign: 'center',
    },
    selectedTabText: {
      color: theme.colors.actionPrimaryPressed,
      fontWeight: '800',
    },
    pressed: {
      opacity: 0.68,
    },
    actionsSlot: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionsButton: {
      width: '100%',
      minWidth: 0,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.actionPrimarySubtle,
      paddingHorizontal: theme.spacing.xs,
      paddingVertical: theme.spacing.xs,
    },
    actionsPlus: {
      fontSize: 24,
      lineHeight: 24,
      color: theme.colors.actionPrimaryPressed,
      fontWeight: '500',
    },
    actionsLabel: {
      ...theme.typography.caption,
      textAlign: 'center',
      color: theme.colors.actionPrimaryPressed,
      fontWeight: '700',
    },
    actionsScroll: { flexShrink: 1 },
    // Retain a scrollable viewport when the catalog changes from hidden to loaded.
    actionsCatalogScroll: { height: 304 },
    actionsContent: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.xs,
      paddingBottom: theme.spacing.lg,
      gap: theme.spacing.md,
    },
    actionRow: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    actionItem: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.sm,
      gap: theme.spacing.xs,
    },
    actionItemDisabled: {
      opacity: 0.45,
    },
    actionLabel: {
      ...theme.typography.label,
      color: theme.colors.textPrimary,
      fontWeight: '700',
      textAlign: 'center',
    },
    disabledActionLabel: { color: theme.colors.textSecondary },
    actionStatus: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    scanAction: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.sm,
    },
    sectionTitle: { ...theme.typography.label, color: theme.colors.textSecondary },
  });
}
