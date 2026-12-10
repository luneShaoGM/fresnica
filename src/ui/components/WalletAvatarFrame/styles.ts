import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function walletAvatarGeometry(size: number, maxRadius: number) {
  return {
    width: size,
    height: size,
    borderRadius: Math.min(size / 4, maxRadius),
    overflow: 'hidden',
    flexShrink: 0,
  } as const;
}

export const fullAvatarImage = { width: '100%', height: '100%' } as const;

export function walletAvatarBackground(theme: AppTheme): string {
  return theme.statusBarContent === 'light' ? theme.colors.surfaceMuted : theme.colors.background;
}

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    frame: {
      // The design's native-background in light mode and raised surface in dark mode.
      backgroundColor: walletAvatarBackground(theme),
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
