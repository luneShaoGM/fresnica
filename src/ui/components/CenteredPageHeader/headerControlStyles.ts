import type { AppTheme } from '@ui/theme';

// For title-bar icon actions; never apply to in-page primary actions.
export const headerControlStyles = (theme: AppTheme) => ({
  headerControl: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radii.md,
    backgroundColor: 'transparent',
  },
  headerControlFeedback: { backgroundColor: theme.colors.actionPrimarySubtle },
} as const);
