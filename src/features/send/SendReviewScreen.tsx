import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { type PassphraseInputHandle } from '@ui/components/PassphraseInput';
import React, { useEffect, useRef, useState } from 'react';
import { PassphrasePrompt } from '../../ui/components/PassphrasePrompt/PassphrasePrompt';
import { ScrollView, Text, View } from 'react-native';

import { Screen } from '@ui/components';

import { amount as xlmFromStroops } from '@capabilities/stellar/classicAmounts';
import type { PaymentReview } from '../../capabilities/payment/buildPaymentReview';
import { useLocalization } from '../../locale';
import { useThemedStyles } from '../../ui/theme';
import { NativeButton } from '@ui/components/NativeButton';
import {
  findReviewValueCollisions,
  ReviewDetails,
  ReviewPublicValue,
  reviewNetworkLabel,
} from '@ui/components/ReviewDetails/ReviewDetails';
import { ReviewAssetSummary } from '../assets/ReviewAssetSummary';
import { reviewedSendAmount, stripAmountPadding } from './sendAmountDisplay';
import { createSendReviewStyles } from './styles';

type Props = Readonly<{
  active?: boolean;
  onCancelAuthorization?: () => void;
  recipientCard?: React.ReactNode;
  sourceCard?: React.ReactNode;
  review: PaymentReview;
  enteredAmount?: string;
  knownIssuers?: readonly string[];
  submitting: boolean;
  passphraseRequired: boolean;
  passphraseInput: React.RefObject<PassphraseInputHandle | null>;
  hasPassphrase: boolean;
  error?: string;
  onPassphrasePresenceChange: (value: boolean) => void;
  onConfirm: () => void;
  onBack: () => void;
}>;

export function SendReviewScreen({
  review,
  enteredAmount,
  knownIssuers = [],
  active = true,
  onCancelAuthorization,
  recipientCard,
  sourceCard,
  submitting,
  passphraseRequired,
  passphraseInput,
  hasPassphrase,
  error,
  onPassphrasePresenceChange,
  onConfirm,
  onBack,
}: Props) {
  const [authorizing, setAuthorizing] = useState(false);
  const previousRequiresPassphrase = useRef(passphraseRequired);
  useEffect(() => {
    if (active && passphraseRequired && !previousRequiresPassphrase.current) setAuthorizing(true);
    previousRequiresPassphrase.current = passphraseRequired;
  }, [active, passphraseRequired]);
  const { t } = useLocalization();
  const styles = useThemedStyles(createSendReviewStyles);
  const memoLabel =
    review.memo === undefined
      ? t('send.memo.type.none')
      : `${t(`send.memo.type.${review.memo.type}`)} · ${review.memo.value}`;
  const operationLabel = t(review.operation === 'create-account' ? 'send.review.createAccount' : 'send.review.payment');
  const issuer = review.asset.kind === 'credit' ? review.asset.issuer : undefined;
  const collisions = findReviewValueCollisions([review.source, review.destination, issuer, ...knownIssuers]);
  const fullSource = collisions.has(review.source);
  const fullDestination = collisions.has(review.destination);

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        title={t('send.step.summary')}
        backLabel={t('common.back')}
        onBack={onBack}
        backDisabled={submitting}
        iconStyle="lucide"
        contentAligned
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.summaryHero}>
          <ReviewAssetSummary
            layout="centered"
            label={operationLabel}
            amount={reviewedSendAmount(review.amount, enteredAmount)}
            asset={review.asset}
            active={active && !submitting}
            forceFullIssuer={issuer !== undefined && collisions.has(issuer)}
          />
        </View>

        {(sourceCard && !fullSource) || (recipientCard && !fullDestination) ? (
          <View style={styles.participants}>
            {!fullSource ? sourceCard : null}
            {!fullDestination ? recipientCard : null}
          </View>
        ) : null}
        <View style={styles.rows}>
          {!sourceCard || fullSource ? (
            <ReviewRow label={t('send.review.from')} value={review.source} publicIdentity forceFull={fullSource} />
          ) : null}
          {!recipientCard || fullDestination ? (
            <ReviewRow
              label={t('send.review.to')}
              value={review.destination}
              publicIdentity
              forceFull={fullDestination}
            />
          ) : null}
          <ReviewRow label={t('review.network')} value={reviewNetworkLabel(review.networkId)} />
          {review.memo ? (
            <ReviewRow
              label={t('send.review.memo')}
              value={memoLabel}
              mono={review.memo.type === 'hash' || review.memo.type === 'return'}
            />
          ) : null}
          <ReviewRow label={t('send.review.fee')} value={formatFee(review.fee)} />
        </View>
        <ReviewDetails appearance="card">
          <ReviewRow label={t('send.review.operation')} value={operationLabel} />
          {!review.memo ? <ReviewRow label={t('send.review.memo')} value={memoLabel} /> : null}
          {review.expiresAtUnixSeconds === undefined ? null : (
            <ReviewRow
              label={t('send.review.expires')}
              value={new Date(review.expiresAtUnixSeconds * 1000).toLocaleString()}
            />
          )}
        </ReviewDetails>
        {error && !authorizing ? (
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </ScrollView>

      <PassphrasePrompt
        visible={authorizing}
        active={active}
        busy={submitting}
        title={t('passphrase.prompt.title')}
        label={t('send.authorization.appPassphrase')}
        hint={t('send.authorization.passphraseHint')}
        confirmLabel={t('passphrase.prompt.sign')}
        busyLabel={t('passphrase.review.submitting')}
        cancelLabel={t('common.cancel')}
        inputRef={passphraseInput}
        hasValue={hasPassphrase}
        error={error}
        expiresAtUnixMs={review.expiresAtUnixSeconds === undefined ? undefined : review.expiresAtUnixSeconds * 1000}
        onExpire={() => {
          passphraseInput.current?.clear();
          setAuthorizing(false);
          onBack();
        }}
        onPresenceChange={onPassphrasePresenceChange}
        onConfirm={onConfirm}
        onCancel={() => {
          passphraseInput.current?.clear();
          setAuthorizing(false);
          onCancelAuthorization?.();
        }}
      />

      <View style={styles.bottomBar}>
        <NativeButton
          disabled={submitting || authorizing || !active}
          label={t('passphrase.review.continue')}
          loading={submitting}
          loadingLabel={t('passphrase.review.submitting')}
          onPress={() => {
            if (submitting || authorizing || !active) return;
            if (passphraseRequired) setAuthorizing(true);
            else onConfirm();
          }}
        />
      </View>
    </Screen>
  );
}

function ReviewRow({
  label,
  value,
  mono = false,
  publicIdentity = false,
  forceFull = false,
}: Readonly<{ label: string; value: string; mono?: boolean; publicIdentity?: boolean; forceFull?: boolean }>) {
  const styles = useThemedStyles(createSendReviewStyles);

  return (
    <View style={styles.reviewRow}>
      <Text style={styles.label}>{label}</Text>
      {publicIdentity ? (
        <ReviewPublicValue value={value} style={styles.value} inRow forceFull={forceFull} />
      ) : (
        <Text selectable style={[styles.value, mono ? styles.mono : undefined]}>
          {value}
        </Text>
      )}
    </View>
  );
}

function formatFee(feeStroops: string): string {
  return `${stripAmountPadding(xlmFromStroops(BigInt(feeStroops)))} XLM`;
}
