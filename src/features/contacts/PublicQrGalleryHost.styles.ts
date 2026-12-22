import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    container: { flex: 1 },
    overlay: { ...StyleSheet.absoluteFill, zIndex: 100, backgroundColor: theme.colors.background },
  });
