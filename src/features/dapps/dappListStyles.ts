import { StyleSheet } from 'react-native';

import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import type { AppTheme } from '@ui/theme';

export const dappListIconLayout = {
  width: 40,
  height: 40,
  borderRadius: 13,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

export const dappListInitialsTypography = { fontSize: 14, fontWeight: '700' } as const;

export function createDappListStyles(theme: AppTheme) {
  const groupChrome = surfaceGroupChrome(theme);
  const styles = StyleSheet.create({
    headerIcon: {
      flexShrink: 0,
      width: 44,
      height: 44,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dangerGlyph: { color: theme.colors.negativeStrong },
    viewAllText: { fontSize: 13, fontWeight: '700', color: theme.colors.actionPrimary },
    groupRow: { flexDirection: 'column', alignItems: 'stretch' },
    groupIdentity: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
    appRow: {
      ...groupChrome.row,
      minHeight: 68,
      paddingVertical: 14,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    appRowFirst: groupChrome.first,
    appRowLast: groupChrome.last,
    appRowMain: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    appIdentity: { flex: 1, minWidth: 0, gap: 3 },
    appTitle: {
      fontSize: 14,
      lineHeight: 18,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    appSubtitle: {
      fontSize: 11,
      lineHeight: 15,
      color: theme.colors.textSecondary,
    },
    listIconFallback: { ...dappListIconLayout, backgroundColor: theme.colors.actionPrimaryMuted },
    listIconArtwork: { ...dappListIconLayout, backgroundColor: 'transparent' },
    listIconInitials: { ...dappListInitialsTypography, color: theme.colors.actionPrimary },
  });
  return {
    ...styles,
    listIcon: {
      appIcon: styles.listIconFallback,
      appArtwork: styles.listIconArtwork,
      appInitials: styles.listIconInitials,
    },
  };
}
