import type { ViewStyle } from 'react-native';
import type { AppTheme } from './types';

// Two-line picker fields share an inset, leading rail and expandable height.
export function formPickerFrame(theme: AppTheme): ViewStyle {
  return {
    minHeight: 64,
    padding: theme.spacing.md,
    gap: theme.spacing.md,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  };
}
