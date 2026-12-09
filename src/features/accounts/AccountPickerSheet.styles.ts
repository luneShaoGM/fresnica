import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: {
      paddingHorizontal: 15,
      paddingTop: theme.spacing.md,
      paddingBottom: theme.spacing.sm,
    },
    list: { borderWidth: 1, borderColor: theme.colors.separatorSubtle, borderRadius: 14, overflow: 'hidden' },
    row: {
      minHeight: 78,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.separatorSubtle,
      paddingHorizontal: 10,
      paddingVertical: 12,
    },
    rowLast: { borderBottomWidth: 0 },
    rowDisabled: {
      opacity: 0.55,
    },
    rowPressed: {
      opacity: 0.7,
    },
    identity: {
      flex: 1,
      minWidth: 0,
      gap: 4,
    },
    nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
    label: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    address: {
      fontSize: 11,
      lineHeight: 15,
      color: theme.colors.textSecondary,
    },
    kind: {
      fontSize: 10,
      lineHeight: 14,
      color: theme.colors.textSecondary,
      borderColor: theme.colors.separatorSubtle,
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 4,
      paddingVertical: 1,
    },
    checkSlot: { width: 20, flexShrink: 0 },
    error: {
      marginTop: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
      borderWidth: 1,
      borderColor: theme.colors.negativeStrong,
      borderRadius: 11,
      fontSize: 13,
      lineHeight: 20,
      color: theme.colors.negativeStrong,
    },
  });
}
