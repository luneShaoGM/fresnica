import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

export function assetAmountPanelStyles(theme: AppTheme) {
  return StyleSheet.create({
    amountPanel: {
      padding: theme.spacing.md,
      gap: theme.spacing.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      borderRadius: theme.radii.lg,
      backgroundColor: theme.colors.surface,
    },
    amountEntry: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
    amountInput: {
      flex: 1,
      minWidth: 48,
      minHeight: 48,
      paddingVertical: theme.spacing.xs,
      ...theme.typography.title,
      color: theme.colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    amountAsset: { maxWidth: '60%', flexShrink: 1, minWidth: 0 },
  });
}
