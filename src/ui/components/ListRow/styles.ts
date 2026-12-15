import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    row: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingVertical: theme.spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
    },
    settingsRow: { minHeight: 56, paddingHorizontal: 13, paddingVertical: 10, gap: 11 },
    securityRow: { minHeight: 62, paddingHorizontal: 13, paddingVertical: 11, gap: 11 },
    last: { borderBottomWidth: 0 },
    leading: {
      minWidth: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    identity: {
      flex: 1,
      gap: theme.spacing.xs,
    },
    compactLeading: { minWidth: 34 },
    settingsIdentity: { minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    securityIdentity: { minWidth: 0, gap: 4 },
    settingsTitle: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
    settingsSubtitle: { flex: 1, minWidth: 0, textAlign: 'right', fontSize: 12, lineHeight: 18 },
    securityTitle: { fontSize: 12.5, lineHeight: 17, fontWeight: '600' },
    securitySubtitle: { fontSize: 10, lineHeight: 14 },
    title: {
      ...theme.typography.label,
      color: theme.colors.textPrimary,
    },
    subtitle: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
    },
    trailing: {
      minWidth: 36,
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    trailingIcon: { color: theme.colors.textSecondary },
    selectedIcon: { color: theme.colors.actionPrimaryPressed },
    selected: {
      backgroundColor: theme.colors.actionPrimarySubtle,
    },
    pressed: {
      opacity: 0.68,
    },
    disabled: {
      opacity: 0.45,
    },
  });
}
