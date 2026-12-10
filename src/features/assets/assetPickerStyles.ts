import { StyleSheet } from 'react-native';
import type { AppTheme } from '../../ui/theme';

export function createAssetPickerStyles(theme: AppTheme) {
  return StyleSheet.create({
    sheet: { flex: 1, paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm },
    header: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
    title: { ...theme.typography.sectionTitle, flex: 1, color: theme.colors.textPrimary },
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
    flowCompactTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-end',
      maxWidth: '100%',
      gap: 5,
      minHeight: 44,
      paddingVertical: 5,
      paddingHorizontal: 8,
      borderWidth: 1,
      borderRadius: 24,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.background,
    },
    flowCompactCode: { flexShrink: 1, minWidth: 0, fontWeight: '700' },
    flowPressed: { backgroundColor: theme.colors.actionPrimarySubtle },
    flowSearchSpacing: {
      marginHorizontal: theme.spacing.md, marginTop: theme.spacing.md, marginBottom: theme.spacing.sm,
    },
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
