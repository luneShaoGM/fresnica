import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';
import { publicAddressField } from '@ui/theme/publicAddressField';

// Measurements from mobile-request-flow.css and the shared wallet sheet.
export const receiveSheetMetrics = {
  bodyInset: 16,
  qrSize: 236,
} as const;

export function createReceiveSheetStyles(theme: AppTheme) {
  const address = publicAddressField(theme);
  return StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { padding: receiveSheetMetrics.bodyInset },
    identity: { alignItems: 'center', gap: 4 },
    accountName: { fontSize: 16, fontWeight: '700', color: theme.colors.textPrimary, textAlign: 'center' },
    network: { ...theme.typography.caption, color: theme.colors.textSecondary, textAlign: 'center' },
    qr: { alignSelf: 'center', marginVertical: 16, borderRadius: 12, overflow: 'hidden' },
    addressCard: address.frame,
    address: address.value,
    primaryAction: { marginTop: 16, marginBottom: theme.spacing.sm },
    shareError: { ...theme.typography.caption, color: theme.colors.negative },
  });
}
