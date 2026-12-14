import { StyleSheet } from 'react-native';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    groups: { gap: 12 },
    card: { ...surfaceGroupChrome(theme).card, overflow: 'hidden' },
    currency: { paddingHorizontal: 14 },
    quote: {
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.separatorSubtle,
    },
    quoteHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', columnGap: 12, rowGap: 2 },
    quoteLabel: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 20 },
    quoteAmount: {
      color: theme.colors.textPrimary,
      fontSize: 13,
      lineHeight: 20,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
      maxWidth: '100%',
    },
    quoteNote: { fontSize: 12, lineHeight: 18, color: theme.colors.textSecondary },
    note: { fontSize: 13, lineHeight: 20, color: theme.colors.textSecondary },
    error: {
      fontSize: 13,
      lineHeight: 20,
      color: theme.colors.negativeStrong,
      backgroundColor: theme.colors.negativeMuted,
      padding: 12,
      borderWidth: 1,
      borderColor: theme.colors.negative,
      borderRadius: 12,
    },
  });
}
