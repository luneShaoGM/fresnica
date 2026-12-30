import { StyleSheet } from 'react-native';
import type { AppTheme } from '../../theme';
export const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    content: { paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.lg, gap: theme.spacing.md },
    standaloneContent: { paddingTop: theme.spacing.md },
    description: { ...theme.typography.caption, color: theme.colors.textSecondary },
    field: { gap: theme.spacing.xs },
    label: { ...theme.typography.caption, color: theme.colors.textPrimary, fontWeight: '600' },
    placeholder: { color: theme.colors.textTertiary },
    input: {
      backgroundColor: theme.colors.surfaceMuted,
      color: theme.colors.textPrimary,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radii.md,
      padding: theme.spacing.md,
      minHeight: 52,
    },
    actions: { marginTop: theme.spacing.lg, flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
    action: { flexGrow: 1, flexBasis: 0, minWidth: 116 },
    error: { color: theme.colors.negativeStrong, fontSize: 14, lineHeight: 20 },
  });
