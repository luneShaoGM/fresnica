import { StyleSheet } from 'react-native';
import type { AppTheme } from '@ui/theme';

// Keep every icon accessible at 44dp. Group controls as one non-shrinking row.
export const networkNodeActionGeometry = {
  width: 44,
  height: 44,
  flexShrink: 0,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      minHeight: 52,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.xs,
      gap: theme.spacing.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.separatorSubtle,
    },
    // Reserve room for readable identity; a narrow viewport may move the whole
    // action group together rather than clip text or reduce the hit targets.
    identity: { flexDirection: 'row', alignItems: 'center', flexBasis: 104, flexGrow: 1, flexShrink: 1, minWidth: 0 },
    identityWithSelection: { flexBasis: 148 },
    copy: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
    endpoint: { flexShrink: 1, minWidth: 0, ...theme.typography.body, fontWeight: '600', color: theme.colors.textPrimary },
    identityBadge: { flexShrink: 1, maxWidth: '50%' },
    badge: { ...theme.typography.caption, color: theme.colors.textSecondary, fontWeight: '600',
      backgroundColor: theme.colors.surfaceMuted, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
    action: { ...networkNodeActionGeometry, borderRadius: 12 },
    glyph: { color: theme.colors.textSecondary },
    healthy: { color: theme.colors.positive },
    failed: { color: theme.colors.negativeStrong },
    healthBadge: { position: 'absolute', right: 5, bottom: 5, backgroundColor: theme.colors.surface,
      borderRadius: 8, padding: 1 },
    diagnostics: { padding: theme.spacing.sm, gap: theme.spacing.xs },
    diagnosticTitle: { ...theme.typography.body, fontWeight: '600', color: theme.colors.textPrimary },
    diagnosticText: { ...theme.typography.caption, color: theme.colors.textSecondary },
    pressed: { backgroundColor: theme.colors.actionPrimarySubtle },
    disabled: { opacity: 0.5 },
    actions: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', flexShrink: 0, marginLeft: 'auto' },
    highlighted: { backgroundColor: theme.colors.actionPrimaryMuted },
    last: { borderBottomWidth: 0 },
  });
}
