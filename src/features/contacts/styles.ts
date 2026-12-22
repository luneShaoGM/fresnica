import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    destinationContent: { padding: theme.spacing.md, gap: theme.spacing.sm },
    destinationHeading: { ...theme.typography.sectionTitle, color: theme.colors.textPrimary, marginBottom: theme.spacing.xs },
    content: { padding: theme.spacing.md, gap: theme.spacing.md },
    sheet: { flex: 1 },
    pageScroll: { flex: 1, minHeight: 0 },
    pageScrollContent: { flexGrow: 1 },
    pageEditor: { flexGrow: 1, gap: theme.spacing.md, paddingTop: theme.spacing.sm },
    pageAvatar: { alignItems: 'center', marginVertical: theme.spacing.sm },
    pageFieldLabel: { ...theme.typography.label, color: theme.colors.textPrimary },
    pageAddressField: { gap: theme.spacing.xs },
    pageAddressEntry: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.xs,
      borderRadius: theme.radii.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    pageAddressFocused: { borderColor: theme.colors.actionPrimary },
    pageAddressInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 56,
      paddingHorizontal: theme.spacing.xs,
      paddingVertical: theme.spacing.xs,
      fontSize: 13,
      lineHeight: 18,
      color: theme.colors.textPrimary,
      textAlignVertical: 'top',
    },
    pageActions: { marginTop: 'auto', paddingTop: theme.spacing.md, gap: theme.spacing.sm },
    title: { ...theme.typography.sectionTitle, color: theme.colors.textPrimary },
    hint: { ...theme.typography.caption, color: theme.colors.textSecondary },
    address: { ...theme.typography.body, color: theme.colors.textPrimary },
    error: { ...theme.typography.body, color: theme.colors.negative },
    actions: { gap: theme.spacing.sm },
    partyRow: {
      minHeight: 48, paddingHorizontal: 12, paddingVertical: theme.spacing.sm, gap: theme.spacing.xs,
      alignItems: 'center', flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.border,
    },
    partyLabel: { ...theme.typography.caption, color: theme.colors.textSecondary, flexShrink: 1, maxWidth: '40%' },
    partyAddress: { ...theme.typography.label, color: theme.colors.textPrimary, flex: 1, textAlign: 'right' },
    moreActions: { fontSize: 24, lineHeight: 28, color: theme.colors.textSecondary },
    card: { gap: theme.spacing.xs, marginVertical: theme.spacing.sm },
    scanContent: { flexGrow: 1, padding: theme.spacing.md, gap: theme.spacing.md },
    // Keep a usable preview while allowing controls to scroll on short screens.
    scanFrame: { flex: 1, minHeight: 160, overflow: 'hidden', borderRadius: theme.radii.md },
    confirmation: {
      padding: theme.spacing.md,
      gap: theme.spacing.md,
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radii.md,
    },
  });
}
