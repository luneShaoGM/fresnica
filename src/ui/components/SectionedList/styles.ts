import { StyleSheet } from 'react-native';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  const chrome = surfaceGroupChrome(theme);
  return StyleSheet.create({
    list: { flex: 1, minHeight: 0 },
    content: { paddingBottom: theme.spacing.xl },
    row: chrome.row,
    first: chrome.first,
    last: chrome.last,
    header: {
      backgroundColor: theme.colors.background,
      paddingTop: theme.spacing.md,
      paddingBottom: theme.spacing.xs,
    },
    heading: { ...theme.typography.label, color: theme.colors.textSecondary },
  });
}
