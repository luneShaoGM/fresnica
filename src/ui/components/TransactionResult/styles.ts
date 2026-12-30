import { StyleSheet } from 'react-native';

import type { AppTheme } from '@ui/theme';
import { contrastText } from '@ui/theme/appearanceTheme';

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    screen: {
      flex: 1,
    },
    body: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.xl,
      paddingBottom: theme.spacing.lg,
      gap: theme.spacing.lg,
    },
    inlineScreen: { backgroundColor: theme.colors.background },
    inlineBody: { justifyContent: 'flex-start', paddingTop: theme.spacing.xl, gap: theme.spacing.md },
    inlineMark: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
    inlineCard: {
      backgroundColor: theme.colors.surface,
      padding: theme.spacing.md,
      gap: theme.spacing.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      borderRadius: theme.radii.md,
    },
    inlineFooter: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.sm,
      paddingBottom: theme.spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.separatorSubtle,
      backgroundColor: theme.colors.surface,
    },
    hero: {
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    title: {
      ...theme.typography.title,
      color: theme.colors.textPrimary,
      textAlign: 'center',
    },
    subtitle: {
      ...theme.typography.body,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    mark: {
      width: 112,
      height: 112,
      borderRadius: 56,
      borderWidth: 6,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surface,
    },
    markText: {
      fontSize: 48,
      lineHeight: 56,
      fontWeight: '700',
    },
    card: {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radii.lg,
      padding: theme.spacing.lg,
      gap: theme.spacing.sm,
      shadowColor: theme.colors.secondary,
      shadowOffset: { width: 0, height: theme.elevation.medium.offsetY },
      shadowOpacity: theme.elevation.medium.opacity,
      shadowRadius: theme.elevation.medium.radius,
      elevation: theme.elevation.medium.androidElevation,
    },
    detail: {
      gap: theme.spacing.xs,
    },
    detailInline: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
    cardLabel: { ...theme.typography.body, color: theme.colors.textSecondary, flexShrink: 1 },
    cardValue: { ...theme.typography.label, color: theme.colors.textPrimary, flexShrink: 1, textAlign: 'right' },
    detailPageDivider: { height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.separatorSubtle },
    cardDivider: {
      height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.separatorSubtle,
      marginHorizontal: -theme.spacing.md,
    },
    detailLabel: {
      ...theme.typography.caption,
      fontWeight: '700',
      color: theme.colors.textSecondary,
    },
    detailValue: {
      ...theme.typography.body,
      color: theme.colors.textPrimary,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.separatorSubtle,
      marginVertical: theme.spacing.xs,
    },
    actions: {
      gap: theme.spacing.sm,
    },
    secondaryButton: {
      minHeight: 48,
      borderRadius: theme.radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    secondaryText: {
      ...theme.typography.button,
      textAlign: 'center',
      color: theme.colors.textPrimary,
    },
    notice: {
      ...theme.typography.caption,
      color: theme.colors.negativeStrong,
      textAlign: 'center',
    },
    footer: {
      paddingTop: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.lg,
    },
    primaryButton: {
      minHeight: 52,
      borderRadius: theme.radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    primaryText: {
      ...theme.typography.button,
      textAlign: 'center',
    },
    disabled: {
      opacity: 0.45,
    },
    successScreen: { backgroundColor: theme.colors.positiveMuted },
    successTone: { color: theme.colors.positive },
    successMark: { borderColor: theme.colors.positive },
    successButton: { backgroundColor: theme.colors.positive },
    failedScreen: { backgroundColor: theme.colors.negativeMuted },
    failedTone: { color: theme.colors.negative },
    failedMark: { borderColor: theme.colors.negative },
    failedButton: { backgroundColor: theme.colors.negative },
    unverifiedScreen: { backgroundColor: theme.colors.warningMuted },
    unverifiedTone: { color: theme.colors.warning },
    unverifiedMark: { borderColor: theme.colors.warning },
    unverifiedButton: { backgroundColor: theme.colors.warning },
    onSuccessText: { color: contrastText(theme.colors.positive) },
    onFailedText: { color: contrastText(theme.colors.negative) },
    onWarningText: { color: contrastText(theme.colors.warning) },
  });
}

export function createTransactionDetailsStyles(theme: AppTheme) {
  return StyleSheet.create({
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.separatorSubtle },
    card: {
      backgroundColor: theme.colors.surface,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
    },
    actions: { gap: theme.spacing.sm, marginTop: theme.spacing.md },
    row: {
      minHeight: 44, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm,
      flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm,
    },
    stacked: { alignItems: 'stretch', flexDirection: 'column' },
    label: { ...theme.typography.body, color: theme.colors.textSecondary, flexShrink: 1, maxWidth: '55%' },
    value: { ...theme.typography.label, color: theme.colors.textPrimary, flex: 1, minWidth: 0, textAlign: 'right' },
    fullWidth: { maxWidth: '100%' },
    stackedValue: { flex: 0, textAlign: 'left' },
    action: {
      minHeight: 48, borderRadius: theme.radii.md, borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border, backgroundColor: theme.colors.surface, alignItems: 'center',
      justifyContent: 'center', paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm,
    },
    actionLabel: {
      ...theme.typography.button,
      alignSelf: 'stretch',
      flexShrink: 0,
      minWidth: 0,
      color: theme.colors.textPrimary,
      textAlign: 'center',
    },
    muted: { opacity: 0.56 },
  });
}
