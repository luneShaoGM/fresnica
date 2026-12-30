import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

// Natural-height content must be able to shrink and scroll at the modal cap.
export const bottomSheetContentScrollStyle = { flexGrow: 0, flexShrink: 1, minHeight: 0 } as const;

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    pickerPanel: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface },
    pickerLayout: { flex: 1, minHeight: 0 },
    titleDivider: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.separatorSubtle },
    pickerHeader: {
      paddingHorizontal: theme.spacing.md,
      paddingTop: 4,
      paddingBottom: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    headerDivider: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    pickerTitle: { flex: 1, minWidth: 0, fontSize: 18, lineHeight: 24, fontWeight: '700', color: theme.colors.textPrimary },
    pickerClose: {
      width: 44,
      height: 44,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pickerPressed: { backgroundColor: theme.colors.actionPrimarySubtle },
    pickerFooter: { paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
    pickerCancel: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    pickerCancelText: { ...theme.typography.button, color: theme.colors.textPrimary },
    contentPanel: { flexShrink: 1 },
    panel: {
      flex: 1,
      minHeight: 0,
      paddingTop: theme.spacing.md,
      paddingBottom: theme.spacing.lg,
      backgroundColor: theme.colors.background,
    },
  });
}
