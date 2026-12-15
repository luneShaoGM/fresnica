import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';
export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    compact: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      padding: theme.spacing.md,
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.surfaceMuted,
    },
    selectable: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingVertical: theme.spacing.md,
    },
    pressed: { backgroundColor: theme.colors.surfaceMuted },
    accountIdentityRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
    accountIdentityStack: { alignSelf: 'stretch', alignItems: 'center', gap: theme.spacing.sm },
    accountIdentityText: { flex: 1, minWidth: 0, gap: 4 },
    accountIdentityTextStack: { flex: 0, alignSelf: 'stretch' },
    accountIdentityHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
    accountIdentityHeadingStack: { justifyContent: 'center' },
    accountIdentityName: { fontSize: 14, lineHeight: 20, fontWeight: '700', flexShrink: 1 },
    accountIdentityNameStack: { fontSize: 17, lineHeight: 23, textAlign: 'center' },
    accountAddress: { ...theme.typography.caption, color: theme.colors.textSecondary, fontVariant: ['tabular-nums'] },
    compactIdentity: { minWidth: 0 },
    compactRole: { maxWidth: '36%', flexShrink: 1, gap: theme.spacing.xs },
    roleText: { textAlign: 'right' },
    identity: { flex: 1, minWidth: 0, gap: theme.spacing.xs },
    label: { ...theme.typography.caption, color: theme.colors.textSecondary },
    name: { ...theme.typography.label, color: theme.colors.textPrimary },
    address: { ...theme.typography.caption, color: theme.colors.textSecondary },
  });
}
