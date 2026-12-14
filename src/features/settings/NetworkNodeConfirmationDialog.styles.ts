import { Platform, StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 1, maxHeight: 420 },
    content: { gap: theme.spacing.md },
    title: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: theme.colors.textPrimary, textAlign: 'center' },
    target: {
      gap: 6,
      padding: 12,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.separatorSubtle,
    },
    network: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: theme.colors.textPrimary, textAlign: 'center' },
    endpoint: {
      fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
      fontSize: 12,
      lineHeight: 18,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    detail: { ...theme.typography.caption, color: theme.colors.textSecondary, textAlign: 'center' },
    error: { ...theme.typography.caption, color: theme.colors.negativeStrong, textAlign: 'center' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    action: { flexGrow: 1, flexBasis: 112, minWidth: 96 },
  });
}
