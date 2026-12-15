import {StyleSheet} from 'react-native';

import type {AppTheme} from '@ui/theme';
import {surfaceGroupChrome} from './surfaceGroupStyles';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    card: surfaceGroupChrome(theme).card,
    inset: {
      padding: theme.spacing.md,
      gap: theme.spacing.sm,
    },
    title: {
      ...theme.typography.sectionTitle,
      color: theme.colors.textPrimary,
    },
    description: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
    },
  });
}
