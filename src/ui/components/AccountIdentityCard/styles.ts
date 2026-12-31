import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';
import { formPickerFrame } from '@ui/theme/formPickerFrame';
export const compactAccountAvatarSize = 32;

export function compactAccountCardGeometry(theme: AppTheme) {
  return { minHeight: 52, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.xs, gap: theme.spacing.sm };
}

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    compact: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      ...compactAccountCardGeometry(theme),
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.surface,
    },
    participantCard: {
      minHeight: 52,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
    },
    detailField: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: theme.spacing.sm },
    detailLabel: { ...theme.typography.caption, color: theme.colors.textSecondary, maxWidth: '40%', flexShrink: 1 },
    detailValue: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: theme.spacing.xs },
    detailIdentity: { flexShrink: 1, minWidth: 0, alignItems: 'flex-end', gap: 2 },
    detailName: { ...theme.typography.caption, fontWeight: '600', color: theme.colors.textPrimary, textAlign: 'right' },
    detailAddress: { ...theme.typography.caption, color: theme.colors.textSecondary, textAlign: 'right' },
    embeddedCard: { paddingHorizontal: 12, paddingVertical: theme.spacing.xs, borderRadius: 0, backgroundColor: 'transparent' },
    fieldCard: { ...formPickerFrame(theme), padding: undefined, ...compactAccountCardGeometry(theme) },
    selectable: {
      flexDirection: 'row',
      alignItems: 'center',
      ...compactAccountCardGeometry(theme),
    },
    recipient: { minHeight: 52, paddingVertical: theme.spacing.xs, paddingHorizontal: theme.spacing.xs },
    recipientIdentity: { gap: 2 },
    recipientAddress: { alignSelf: 'flex-start', fontVariant: ['tabular-nums'] },
    contact: {
      ...compactAccountCardGeometry(theme),
    },
    contactMemo: {
      flexShrink: 1,
      maxWidth: '60%',
      borderRadius: 5,
      paddingHorizontal: 5,
      paddingVertical: 2,
      backgroundColor: theme.colors.background,
      color: theme.colors.textSecondary,
      fontSize: 10,
      lineHeight: 14,
      overflow: 'hidden',
    },
    pressed: { backgroundColor: theme.colors.surfaceMuted },
    accountIdentityRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
    accountIdentityStack: { alignSelf: 'stretch', alignItems: 'center', gap: theme.spacing.sm },
    accountIdentityText: { flex: 1, minWidth: 0, gap: 2 },
    accountIdentityTextStack: { flex: 0, alignSelf: 'stretch' },
    accountIdentityHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
    accountIdentityHeadingStack: { justifyContent: 'center' },
    accountIdentityName: { fontSize: 14, lineHeight: 20, fontWeight: '700', flexShrink: 1 },
    accountIdentityNameStack: { fontSize: 17, lineHeight: 23, textAlign: 'center' },
    accountAddress: { ...theme.typography.caption, color: theme.colors.textSecondary, fontVariant: ['tabular-nums'] },
    compactIdentity: { minWidth: 0 },
    roleHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.xs, marginBottom: theme.spacing.xs },
    externalRole: { ...theme.typography.caption, color: theme.colors.textSecondary, flexShrink: 1 },
    compactRole: { maxWidth: '36%', flexShrink: 1, gap: theme.spacing.xs },
    roleText: { textAlign: 'right' },
    identity: { flex: 1, minWidth: 0, gap: 2 },
    label: { ...theme.typography.caption, color: theme.colors.textSecondary },
    name: { ...theme.typography.label, color: theme.colors.textPrimary },
    address: { ...theme.typography.caption, color: theme.colors.textSecondary },
  });
}
