import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createDappApprovalStyles(theme: AppTheme) {
  return StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
    content: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.md,
      paddingBottom: theme.spacing.xs,
      gap: theme.spacing.md,
    },
    intro: { gap: theme.spacing.md },
    identity: { alignItems: 'center', gap: theme.spacing.xs },
    iconTile: {
      width: 48,
      height: 48,
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.actionPrimaryMuted,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: theme.spacing.xs,
    },
    icon: { color: theme.colors.actionPrimary },
    artwork: {
      width: 40, height: 40, borderRadius: theme.radii.md, overflow: 'hidden',
      alignItems: 'center', justifyContent: 'center',
    },
    initials: { ...theme.typography.label, color: theme.colors.actionPrimary },
    name: { ...theme.typography.sectionTitle, color: theme.colors.textPrimary, textAlign: 'center', alignSelf: 'stretch' },
    url: { ...theme.typography.caption, color: theme.colors.textSecondary, textAlign: 'center', alignSelf: 'stretch' },
    notice: {
      ...theme.typography.body,
      color: theme.colors.textSecondary,
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.background,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
  });
}
