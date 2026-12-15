import { StyleSheet } from 'react-native';

import type { AppTheme } from '../../../ui/theme';

import { createDappListStyles } from '../dappListStyles';

export function createStyles(theme: AppTheme) {
  const styles = StyleSheet.create({
    content: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 22,
    },
    note: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      marginBottom: 8,
    },
    empty: { fontSize: 14, lineHeight: 21, marginTop: 16, color: theme.colors.textSecondary },
    connectionRow: {
      flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2,
      borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, paddingTop: theme.spacing.sm,
    },
    accountIdentity: { flexGrow: 1, flexShrink: 1, flexBasis: 144, minWidth: 0 },
    disconnect: { maxWidth: '100%', marginStart: 'auto' },
    error: {
      ...theme.typography.caption,
      color: theme.colors.negative,
      marginTop: theme.spacing.md,
    },
  });
  return { ...createDappListStyles(theme), ...styles };
}
