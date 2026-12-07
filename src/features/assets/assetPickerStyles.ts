import { StyleSheet } from 'react-native';
import type { AppTheme } from '../../ui/theme';

export function createAssetPickerStyles(theme: AppTheme) {
  return StyleSheet.create({
    sheet: { flex: 1, paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm },
    header: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
    title: { ...theme.typography.sectionTitle, flex: 1, color: theme.colors.textPrimary },
    search: {
      minHeight: 48,
      borderRadius: theme.radii.md,
      paddingHorizontal: theme.spacing.md,
      color: theme.colors.textPrimary,
      backgroundColor: theme.colors.surfaceMuted,
    },
    list: { paddingBottom: theme.spacing.lg, gap: theme.spacing.sm },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      padding: theme.spacing.md,
      minHeight: 72,
      borderRadius: theme.radii.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    compactRow: { minHeight: 56, paddingVertical: theme.spacing.sm },
    selected: { borderColor: theme.colors.actionPrimary, backgroundColor: theme.colors.actionPrimarySubtle },
    body: { flex: 1, gap: theme.spacing.xs },
    code: { ...theme.typography.label, color: theme.colors.textPrimary },
    detail: { ...theme.typography.caption, color: theme.colors.textSecondary },
    flowTrigger: { borderRadius: 14, minHeight: 64, paddingHorizontal: theme.spacing.md },
    flowIconButton: {
      width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    },
    flowPressed: { backgroundColor: theme.colors.actionPrimarySubtle },
    flowSearchShell: {
      flexDirection: 'row', alignItems: 'center', paddingLeft: 12, gap: theme.spacing.sm,
      marginHorizontal: theme.spacing.md, marginTop: theme.spacing.md, marginBottom: theme.spacing.sm,
      minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border,
    },
    flowSearch: { ...theme.typography.label, fontWeight: '400', flex: 1, paddingVertical: 8, color: theme.colors.textPrimary },
    flowList: { flex: 1 },
    flowListContent: { paddingHorizontal: theme.spacing.md },
    flowRow: {
      flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 70, paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.separatorSubtle,
    },
    flowRowBody: { flex: 1, minWidth: 0, gap: 2 },
    flowUnavailable: { opacity: 0.68 },
    indicator: { ...theme.typography.label, color: theme.colors.actionPrimary },
  });
}
