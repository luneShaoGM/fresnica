import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    touch: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    track: { width: 44, height: 28, borderRadius: 20, flexShrink: 0, padding: 4, alignItems: 'flex-start', justifyContent: 'center' },
    thumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: theme.colors.switchThumb },
    on: { backgroundColor: theme.colors.actionPrimary }, off: { backgroundColor: theme.colors.border },
    disabled: { opacity: 0.55 }, pressed: { opacity: 0.82 },
  });
}
