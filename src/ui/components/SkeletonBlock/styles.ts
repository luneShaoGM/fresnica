import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export const createStyles = (theme: AppTheme) => StyleSheet.create({
  fill: { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.pill },
});
