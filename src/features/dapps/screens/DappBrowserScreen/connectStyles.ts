import { StyleSheet } from 'react-native';

import type { AppTheme } from '../../../../ui/theme';

export function createConnectSheetStyles(theme: AppTheme) {
  return StyleSheet.create({
    scroll: { flex: 1, minHeight: 0 },
    sheet: { paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.md, gap: theme.spacing.md },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
    title: { ...theme.typography.sectionTitle, color: theme.colors.textPrimary, flex: 1, textAlign: 'center' },
    connectTitle: { ...theme.typography.sectionTitle, color: theme.colors.textPrimary, flex: 1, minWidth: 0 },
    hero: { alignItems: 'center', gap: theme.spacing.xs },
    address: { ...theme.typography.caption, color: theme.colors.textSecondary, maxWidth: '100%', textAlign: 'center' },
    avatar: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimaryMuted,
      marginTop: theme.spacing.sm,
    },
    avatarText: { ...theme.typography.title, color: theme.colors.textPrimary },
    name: { ...theme.typography.sectionTitle, color: theme.colors.textPrimary, maxWidth: '100%', textAlign: 'center' },
    origin: { ...theme.typography.caption, color: theme.colors.textSecondary, maxWidth: '100%' },
    message: { ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center' },
    card: {
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
    },
    cardLabel: { ...theme.typography.caption, color: theme.colors.textSecondary, maxWidth: '40%', flexShrink: 1 },
    cardValue: { ...theme.typography.label, color: theme.colors.textPrimary, flexShrink: 1 },
    memoWarning: {
      gap: theme.spacing.xs,
      borderColor: theme.colors.negativeStrong,
      borderWidth: 1,
      borderRadius: theme.radii.md,
      padding: theme.spacing.sm,
    },
    memoWarningText: { ...theme.typography.label, color: theme.colors.negativeStrong },
    hint: { ...theme.typography.caption, color: theme.colors.textTertiary, textAlign: 'center' },
    actions: { flexDirection: 'row', gap: theme.spacing.sm },
    continueAction: { flex: 1, minWidth: 0 },
    action: {
      flex: 1,
      minWidth: 0,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.sm,
      minHeight: 48,
      borderRadius: theme.radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimary,
    },
    secondary: { backgroundColor: theme.colors.surfaceStrong },
    secondaryText: { color: theme.colors.onSurfaceStrong },
    actionText: { ...theme.typography.button, color: theme.colors.onActionPrimary, textAlign: 'center' },
  });
}
