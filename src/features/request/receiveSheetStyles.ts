import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';

// Measurements from mobile-request-flow.css and the shared wallet sheet.
export const receiveSheetMetrics = {
  bodyInset: 16,
  qrSize: 236,
} as const;

export function createReceiveSheetStyles(theme: AppTheme) {
  return StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { padding: receiveSheetMetrics.bodyInset },
    identity: { alignItems: 'center', gap: 4 },
    accountName: { fontSize: 16, fontWeight: '700', color: theme.colors.textPrimary, textAlign: 'center' },
    network: { ...theme.typography.caption, color: theme.colors.textSecondary, textAlign: 'center' },
    qr: { alignSelf: 'center', marginVertical: 20, borderRadius: 12, overflow: 'hidden' },
    addressCard: {
      backgroundColor: theme.colors.background,
      borderColor: theme.colors.border,
      borderRadius: 14,
      borderWidth: 1,
      padding: 14,
    },
    address: { fontSize: 13, lineHeight: 21, fontWeight: '500', color: theme.colors.textPrimary },
    primaryAction: { marginTop: 16 },
    shareError: { ...theme.typography.caption, color: theme.colors.negative },
  });
}
