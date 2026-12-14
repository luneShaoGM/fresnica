import { StyleSheet } from 'react-native';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';

import type { AppTheme } from '../../ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 22,
    },
    note: {
      fontSize: 13,
      lineHeight: 20,
      color: theme.colors.textSecondary,
      marginTop: 8,
      marginBottom: 16,
    },
    card: { ...surfaceGroupChrome(theme).card, overflow: 'hidden' },
    last: { borderBottomWidth: 0 },
    row: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.separatorSubtle,
    },
    labelColumn: {
      flex: 1,
    },
    localName: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    englishName: {
      fontSize: 12,
      lineHeight: 17,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    current: {
      color: theme.colors.actionPrimary,
    },
    pressed: {
      opacity: 0.62,
    },
  });
}
