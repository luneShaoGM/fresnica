import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  const dark = theme.statusBarContent === 'light';
  const scanForeground = dark ? theme.colors.textPrimary : theme.colors.surface;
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
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 12,
      gap: 24,
    },
    quickActionsSection: { gap: 12 },
    actionRow: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    actionItem: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: 10,
      gap: 8,
    },
    actionItemDisabled: {
      opacity: 0.5,
    },
    actionLabel: {
      fontSize: 13,
      lineHeight: 18,
      color: theme.colors.textPrimary,
      fontWeight: '600',
      textAlign: 'center',
      flexShrink: 1,
    },
    actionCopy: { flexShrink: 1, minWidth: 0, gap: 4 },
    disabledActionLabel: { color: theme.colors.textSecondary },
    actionReason: { fontSize: 11, lineHeight: 15, color: theme.colors.textSecondary, textAlign: 'center' },
    scanAction: {
      gap: 8,
      flexDirection: 'row',
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: scanBackground,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    scanLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: scanForeground, flexShrink: 1 },
    sectionTitle: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: theme.colors.textSecondary },
  });
}
