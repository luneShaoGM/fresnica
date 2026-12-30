import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { AppIcon } from '../AppIcon';
import { NativeButton } from '../NativeButton';
import { ReviewDetails } from '../ReviewDetails/ReviewDetails';
import { createStyles } from './styles';
import { TransactionDetailAction, TransactionDetailField, TransactionDetailsSection } from './TransactionDetailsSection';

export type TransactionResultTone = 'success' | 'failed' | 'unverified';
export type TransactionResultDetail = Readonly<{
  label: string;
  value: string;
  valueContent?: React.ReactNode;
  stacked?: boolean;
}>;
export type TransactionResultAction = Readonly<{ label: string; onPress: () => void; disabled?: boolean }>;
type Props = React.PropsWithChildren<
  Readonly<{
    tone: TransactionResultTone;
    layout?: 'tinted' | 'inline-status';
    summary?: React.ReactNode;
    title: string;
    subtitle?: string;
    detailPage?: boolean;
    details: readonly TransactionResultDetail[];
    actions: readonly TransactionResultAction[];
    notice?: string;
    disclosure?: Readonly<{ label?: string; details: readonly TransactionResultDetail[]; actions: readonly TransactionResultAction[] }>;
    primaryAction: TransactionResultAction;
  }>
>;

export function TransactionResult({
  tone,
  title,
  subtitle,
  details,
  actions,
  notice,
  disclosure,
  primaryAction,
  children,
  layout = 'tinted',
  summary,
  detailPage = false,
}: Props) {
  const styles = useThemedStyles(createStyles);
  const inline = layout === 'inline-status';
  const evidenceFirst = inline && tone === 'unverified';
  const colors = {
    success: {
      screen: styles.successScreen,
      text: styles.successTone,
      mark: styles.successMark,
      button: styles.successButton,
      buttonText: styles.onSuccessText,
    },
    failed: {
      screen: styles.failedScreen,
      text: styles.failedTone,
      mark: styles.failedMark,
      button: styles.failedButton,
      buttonText: styles.onFailedText,
    },
    unverified: {
      screen: styles.unverifiedScreen,
      text: styles.unverifiedTone,
      mark: styles.unverifiedMark,
      button: styles.unverifiedButton,
      buttonText: styles.onWarningText,
    },
  }[tone];
  const renderDetails = (rows: readonly TransactionResultDetail[], compact = false) =>
    rows.map((detail, index) => (
      <React.Fragment key={`${detail.label}-${index}`}>
        {index > 0 ? <View style={compact ? styles.cardDivider : styles.divider} /> : null}
        <View style={compact && !detail.valueContent ? styles.detailInline : styles.detail}>
          <Text style={compact ? styles.cardLabel : styles.detailLabel}>{detail.label}</Text>
          {detail.valueContent ?? (
            <Text selectable style={compact ? styles.cardValue : styles.detailValue}>
              {detail.value}
            </Text>
          )}
        </View>
      </React.Fragment>
    ));
  const renderActions = (items: readonly TransactionResultAction[]) =>
    items.length > 0 ? (
      <View style={styles.actions}>
        {items.map(action => (
          <Pressable
            key={action.label}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!action.disabled }}
            disabled={action.disabled}
            onPress={action.onPress}
            style={[styles.secondaryButton, action.disabled ? styles.disabled : undefined]}
          >
            <Text style={styles.secondaryText}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    ) : null;
  return (
    <View style={[styles.screen, inline ? styles.inlineScreen : colors.screen]}>
      <ScrollView contentContainerStyle={[styles.body, inline ? styles.inlineBody : undefined]}>
        <View style={styles.hero}>
          {inline ? (
            <View style={[styles.inlineMark, colors.screen]}>
              <AppIcon
                name={tone === 'unverified' ? 'clock' : tone === 'success' ? 'check' : 'warning'}
                color={colors.text.color}
                size={30}
              />
            </View>
          ) : (
            <View style={[styles.mark, colors.mark]}>
              <Text style={[styles.markText, colors.text]}>{tone === 'success' ? '✓' : '!'}</Text>
            </View>
          )}
          <Text accessibilityLiveRegion="polite" style={styles.title}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {inline ? summary : null}
        {inline && !evidenceFirst ? children : null}
        {!detailPage && (details.length || actions.length || notice || (!inline && children)) ? (
          <View style={inline ? styles.inlineCard : styles.card}>
            {renderDetails(details)}
            {renderActions(actions)}
            {notice ? (
              <Text accessibilityLiveRegion="assertive" style={styles.notice}>
                {notice}
              </Text>
            ) : null}
            {!inline ? children : null}
          </View>
        ) : null}
        {evidenceFirst && !detailPage ? children : null}
        {detailPage ? (
          <TransactionDetailsSection
            label={disclosure?.label}
            rows={(disclosure?.details ?? details).length ? (disclosure?.details ?? details).map((detail, index) => (
              <React.Fragment key={index}>
                {index > 0 ? <View style={styles.detailPageDivider} /> : null}
                <TransactionDetailField label={detail.label} value={detail.value} stacked={detail.stacked} />
              </React.Fragment>
            )) : null}
          >
            {[...(disclosure?.actions ?? []), ...actions].map(action =>
              <TransactionDetailAction key={action.label} {...action} />,
            )}
            {notice ? <Text accessibilityLiveRegion="assertive" style={styles.notice}>{notice}</Text> : null}
          </TransactionDetailsSection>
        ) : disclosure ? (
          <ReviewDetails appearance={inline ? 'card' : undefined}>
            {renderDetails(disclosure.details, inline)}
            {renderActions(disclosure.actions)}
          </ReviewDetails>
        ) : null}
        {evidenceFirst && detailPage ? children : null}
      </ScrollView>
      <View style={inline ? styles.inlineFooter : styles.footer}>
        {inline ? (
          <NativeButton label={primaryAction.label} disabled={primaryAction.disabled} onPress={primaryAction.onPress} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !!primaryAction.disabled }}
            disabled={primaryAction.disabled}
            onPress={primaryAction.onPress}
            style={[styles.primaryButton, colors.button, primaryAction.disabled ? styles.disabled : undefined]}
          >
            <Text style={[styles.primaryText, colors.buttonText]}>{primaryAction.label}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function transactionResultStatusKey(status: string): string {
  switch (status) {
    case 'successful':
    case 'confirmed': return 'activity.detail.status.successful';
    case 'submitted': return 'activity.detail.status.submitted';
    case 'failed':
    case 'rejected': return 'activity.detail.status.failed';
    case 'submitting':
    case 'pending': return 'activity.detail.status.pending';
    case 'uncertain':
    case 'unconfirmed': return 'activity.detail.status.unconfirmed';
    case 'authorization-blocked':
    case 'unsupported-signer':
    case 'unsupported-account-signers':
    case 'watch-only':
    case 'passphrase-required': return 'activity.detail.status.notSubmitted';
    default: return 'activity.detail.status.unknown';
  }
}
