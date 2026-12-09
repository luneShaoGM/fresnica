import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function tokenAvatarFrame(small: boolean, size?: number) {
  const diameter = size ?? (small ? 16 : 40);
  return { width: diameter, height: diameter, borderRadius: diameter / 2, overflow: 'hidden', flexShrink: 0 } as const;
}

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    frame: { backgroundColor: theme.colors.surface },
    image: { width: '100%', height: '100%' },
    // Draw over the artwork so the outline cannot shrink or reframe the logo.
    outline: { ...StyleSheet.absoluteFill, borderWidth: 1, borderColor: theme.colors.border },
    smallOutline: { borderWidth: StyleSheet.hairlineWidth },
  });
}
