import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  const dark = theme.statusBarContent === 'light';
  const scanBackground = dark ? theme.colors.background : theme.colors.textPrimary;

  return StyleSheet.create({
    nodeNotice: { alignItems: 'center', backgroundColor: theme.colors.surface, paddingBottom: theme.spacing.xs },
    syncNotice: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      backgroundColor: theme.colors.surface,
      padding: theme.spacing.sm,
      textAlign: 'center',
    },
    tabBarFrame: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    tabBar: {
      minHeight: 78,
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 2,
      paddingHorizontal: 5,
      paddingTop: 7,
      paddingBottom: 11,
    },
    tab: {
      flex: 1,
      minWidth: 0,
      minHeight: 54,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    tabText: {
      fontSize: 11,
      lineHeight: 13,
      color: theme.colors.textSecondary,
      fontWeight: '500',
      textAlign: 'center',
    },
    selectedTabText: {
      color: theme.colors.actionPrimary,
      fontWeight: '600',
    },
    pressed: {
      opacity: 0.68,
    },
    actionsTile: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.radii.lg,
      backgroundColor: scanBackground,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: dark ? theme.colors.border : scanBackground,
    },
    actionsScroll: { flexGrow: 0, flexShrink: 1 },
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
