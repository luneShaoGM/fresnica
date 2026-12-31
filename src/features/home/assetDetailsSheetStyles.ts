import { businessSheetGeometry } from '@ui/components/AppModal/styles';
import { StyleSheet } from 'react-native';
import { walletAvatarGeometry } from '@ui/components/WalletAvatarFrame/styles';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';

import type { AppTheme } from '../../ui/theme';

export const assetDetailsArtworkSize = 64;
// Keep the native route's existing 12 dp sticky-scroll lead-in. Its visual
// handle and lead-in together match the ordinary sheet header region.
const nativeHeaderInset = 12;
const assetActionRadius = 12;

export function createAssetDetailsSheetStyles(theme: AppTheme) {
  return StyleSheet.create({
    sheet: { flex: 1, backgroundColor: theme.colors.surface },
    headerContainer: { backgroundColor: theme.colors.surface },
    dragTarget: { alignItems: 'center', justifyContent: 'center', height: businessSheetGeometry.dragTargetHeight - nativeHeaderInset },
    dragHandle: { width: businessSheetGeometry.handleWidth, height: businessSheetGeometry.handleHeight, borderRadius: businessSheetGeometry.handleRadius, backgroundColor: theme.colors.border },
    details: { gap: theme.spacing.md },
    body: { flex: 1 },
    bodyContent: { gap: 14, paddingTop: nativeHeaderInset, paddingBottom: theme.spacing.md },
    insetBody: { flexGrow: 1, minWidth: 0, paddingHorizontal: theme.spacing.md, gap: 14 },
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
    issuerConfirm: { minHeight: 44, maxWidth: '40%', flexShrink: 0, justifyContent: 'center', paddingHorizontal: theme.spacing.xs },
    issuerConfirmText: { ...theme.typography.label, color: theme.colors.textPrimary },
    issuerOverlay: { ...StyleSheet.absoluteFill, zIndex: 1 },
    issuerPopover: {
      position: 'absolute',
      left: 16,
      right: 16,
      borderRadius: theme.radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.xs,
      shadowColor: theme.colors.secondary,
      shadowOpacity: theme.elevation.high.opacity,
      shadowRadius: theme.elevation.high.radius,
      shadowOffset: { width: 0, height: theme.elevation.high.offsetY },
      elevation: theme.elevation.high.androidElevation,
    },
    issuerPopoverScroll: { flexGrow: 0, flexShrink: 1 },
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
      borderRadius: assetActionRadius,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.actionPrimary,
    },
    secondaryAction: { backgroundColor: theme.colors.surfaceStrong },
    actionText: { ...theme.typography.button, color: theme.colors.onActionPrimary },
    remove: {
      minHeight: 44,
      borderRadius: assetActionRadius,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceMuted,
    },
    removeText: { ...theme.typography.label, color: theme.colors.negativeStrong },
    helper: { ...theme.typography.caption, color: theme.colors.textSecondary, textAlign: 'center' },
    status: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.sm },
    loadingTitle: { ...theme.typography.label, color: theme.colors.textPrimary, marginTop: theme.spacing.sm },
    loadingArtwork: walletAvatarGeometry(assetDetailsArtworkSize, theme.radii.lg),
    loadingTotal: { width: '36%', height: 24, marginTop: theme.spacing.xs },
    loadingField: { width: '38%', height: 10, marginEnd: 'auto' },
    loadingValue: { width: '20%', height: 10 },
    statusText: { ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center' },
    disabled: { opacity: 0.45 },
  });
}
