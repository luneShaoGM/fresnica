import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export const createStyles = (theme: AppTheme) => StyleSheet.create({
  shape: { borderRadius: theme.radii.pill },
  fill: { backgroundColor: theme.colors.border },
});
