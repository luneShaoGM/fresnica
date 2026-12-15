import { StyleSheet } from 'react-native';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';

import type { AppTheme } from '../../ui/theme';

export const assetDetailsArtworkSize = 64;

export function createAssetDetailsSheetStyles(theme: AppTheme) {
  return StyleSheet.create({
    sheet: { flex: 1, backgroundColor: theme.colors.surface },
    headerContainer: { backgroundColor: theme.colors.surface },
    dragTarget: { alignItems: 'center', justifyContent: 'center', height: 28 },
    dragHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: theme.colors.border },
    details: { gap: theme.spacing.md },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.md,
    },
    favorite: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    title: { ...theme.typography.sectionTitle, color: theme.colors.textPrimary, flex: 1 },
    body: { flex: 1 },
    bodyContent: { gap: 14, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 16 },
    balanceBlock: { alignItems: 'center', gap: theme.spacing.xs, paddingVertical: theme.spacing.md },
    amount: {
      fontSize: 30,
      lineHeight: 40,
      fontWeight: '700',
      color: theme.colors.textPrimary,
      maxWidth: '100%',
      flexShrink: 1,
      textAlign: 'center',
    },
    code: { ...theme.typography.label, color: theme.colors.textSecondary },
    card: {
      ...surfaceGroupChrome(theme).card,
      paddingHorizontal: 14,
      paddingVertical: 4,
    },
    cardTitle: { ...theme.typography.caption, color: theme.colors.textSecondary, fontWeight: '700' },
    trustline: {
      gap: theme.spacing.xs,
      paddingVertical: theme.spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.separatorSubtle,
    },
    trustlineIssuer: {
      ...theme.typography.caption,
      color: theme.colors.textSecondary,
      minWidth: 0,
      maxWidth: '100%',
    },
    cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0, minHeight: 44, paddingVertical: 8 },
    cardLabel: { ...theme.typography.caption, color: theme.colors.textSecondary, flexShrink: 1 },
    cardValue: {
      ...theme.typography.label,
      color: theme.colors.textPrimary,
      flex: 1,
      minWidth: 0,
      textAlign: 'right',
    },
    warning: { ...theme.typography.caption, color: theme.colors.negativeStrong },
    issuerRow: { flexDirection: 'column', width: '100%', minWidth: 0, gap: theme.spacing.xs, paddingVertical: 8 },
    issuerValue: { flexDirection: 'row', alignItems: 'center', width: '100%', minWidth: 0, gap: theme.spacing.xs },
    issuerAddress: {
      ...theme.typography.label,
      color: theme.colors.textPrimary,
      flex: 1,
      minWidth: 0,
    },
    actions: { flexDirection: 'row', gap: theme.spacing.sm },
    action: {
      flex: 1,
      minHeight: 48,
      borderRadius: theme.radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimary,
    },
    secondaryAction: { backgroundColor: theme.colors.surfaceStrong },
    actionText: { ...theme.typography.button, color: theme.colors.onActionPrimary },
    remove: {
      minHeight: 44,
      borderRadius: theme.radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    removeText: { ...theme.typography.label, color: theme.colors.negativeStrong },
    helper: { ...theme.typography.caption, color: theme.colors.textSecondary, textAlign: 'center' },
    status: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.sm },
    loadingArtwork: {
      width: assetDetailsArtworkSize,
      height: assetDetailsArtworkSize,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statusText: { ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center' },
    disabled: { opacity: 0.45 },
  });
}
