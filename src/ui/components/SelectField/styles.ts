import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

export const overlayFrame = StyleSheet.create({ fill: { flex: 1 } });

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    field: { minWidth: 0, gap: theme.spacing.sm },
    label: { ...theme.typography.label, color: theme.colors.textPrimary },
    trigger: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radii.md,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      backgroundColor: theme.colors.surface,
    },
    settingRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 },
    settingLabel: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, fontWeight: '600', color: theme.colors.textPrimary },
    settingHit: { maxWidth: '50%', minHeight: 44, minWidth: 44, justifyContent: 'center' },
    settingTrigger: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: theme.colors.background },
    settingText: { fontSize: 13, lineHeight: 18 },
    settingValue: { minWidth: 0, flexShrink: 1 },
    formLabel: { color: theme.colors.textSecondary, fontSize: 12, lineHeight: 16 },
    formTrigger: { minHeight: 48, borderRadius: 11, paddingHorizontal: 12, backgroundColor: theme.colors.background },
    assetTrigger: { minHeight: 58, gap: 10, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
    assetName: { fontSize: 14, lineHeight: 18, fontWeight: '600' },
    copy: { flex: 1, minWidth: 0, gap: theme.spacing.xs },
    value: { ...theme.typography.body, color: theme.colors.textPrimary },
    description: { ...theme.typography.caption, color: theme.colors.textSecondary },
    chevron: { ...theme.typography.sectionTitle, color: theme.colors.textSecondary },
    menuSurface: {
      position: 'absolute', backgroundColor: theme.colors.surface, borderRadius: theme.radii.md,
      borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border,
      shadowColor: theme.colors.secondary, shadowOpacity: theme.elevation.high.opacity,
      shadowRadius: theme.elevation.high.radius, shadowOffset: { width: 0, height: theme.elevation.high.offsetY },
      elevation: theme.elevation.high.androidElevation,
    },
    menuScroll: { flexGrow: 0, flexShrink: 1, borderRadius: theme.radii.md },
    options: { gap: theme.spacing.xs, padding: theme.spacing.sm },
    option: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      borderRadius: theme.radii.md,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      backgroundColor: theme.colors.surfaceMuted,
    },
    commandTrigger: { width: 44, height: 44, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
    commandGlyph: { color: theme.colors.textSecondary },
    commandDanger: { color: theme.colors.negativeStrong },
    selected: { backgroundColor: theme.colors.surfaceStrong },
    selectedText: { color: theme.colors.onSurfaceStrong },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.82 },
  });
}
