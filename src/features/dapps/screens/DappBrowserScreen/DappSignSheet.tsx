import { bottomSheetContentScrollStyle } from '@ui/components/BottomSheet';
import { TransactionReviewSheet } from '@ui/components/TransactionReviewSheet';
import { stripAmountPadding } from '@ui/formatDisplayAmount';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import {
  isDappOfferIntent,
  type DappPathAsset,
  type DappSorobanIntent,
  type DappTransactionIntent,
} from '../../../../capabilities/dapp-interaction/dappTransactionIntent';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { NativeButton } from '@ui/components/NativeButton';
import { findReviewValueCollisions, hasReviewValueCollision, ReviewDetails, ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { useLocalization } from '../../../../locale';
import { createConnectSheetStyles } from './connectStyles';

import type { DappAuthorizationIntent } from '../../../../capabilities/dapp-interaction/dappAuthorizationSigner';

import { assetName, dappOperationDetails } from './dappOperationDetails';

type Props = Readonly<{
  visible: boolean;
  reviewRevision?: number;
  origin: string;
  passphraseRequired: boolean;
  startWithPassphrase?: boolean;
  failed: boolean;
  busy?: boolean;
  submitsAsset?: boolean;
  network: string;
  expiresAt?: number;
  onExpired?: () => void;
  memoAcknowledged?: boolean;
  onAcknowledgeMemo?: () => void;
  onConfirm: (appPassphrase: string) => void;
  onReject: () => void;
}> &
  (
    | Readonly<{ intent: DappTransactionIntent; message?: never; authorizationIntent?: never }>
    | Readonly<{ intent?: never; message: string; address: string; authorizationIntent?: never }>
    | Readonly<{ intent?: never; message?: never; authorizationIntent: DappAuthorizationIntent }>
  );

function BlendAuthorizationDetails({
  operation,
}: Readonly<{ operation: DappSorobanIntent }>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createConnectSheetStyles);
  const auth = operation.blendAuthorization;
  if (!auth) return null;
  const debit = stripAmountPadding(operation.amount) + ' ' + operation.assetCode;
  return (
    <>
      {auth.transfersXlmToPool ? (
        <Text style={styles.hint}>{t('dapps.signAuth.authorizedTransfer')}</Text>
      ) : null}
      <ReviewDetails appearance="card" label={t('dapps.signAuth.callTree')}>
        <Text selectable style={styles.cardValue}>{operation.contract} · submit</Text>
        <Text selectable style={styles.cardValue}>from / spender / to: {auth.account}</Text>
        <Text selectable style={styles.cardValue}>request_type: {auth.requestType}</Text>
        <Text selectable style={styles.cardValue}>{t('dapps.sign.asset')}: {auth.assetContract}</Text>
        <Text selectable style={styles.cardValue}>{t('dapps.sign.amount')}: {debit}</Text>
        {auth.transfersXlmToPool ? (
          <View style={styles.card}>
            <Text selectable style={styles.cardValue}>{auth.assetContract} · transfer</Text>
            <Text selectable style={styles.cardValue}>{t('dapps.sign.source')}: {auth.account}</Text>
            <Text selectable style={styles.cardValue}>{t('dapps.sign.destination')}: {operation.contract}</Text>
            <Text selectable style={styles.cardValue}>{t('dapps.sign.amount')}: {debit}</Text>
          </View>
        ) : null}
      </ReviewDetails>
    </>
  );
}

function transactionValueCollisions(intent: DappTransactionIntent | undefined): ReadonlySet<string> {
  if (!intent) return new Set();
  const values: (string | undefined)[] = [intent.source, intent.hash];
  const addAsset = (asset: DappPathAsset) => { values.push(asset.issuer); };
  for (const operation of intent.operations) {
    if ('source' in operation) values.push(operation.source);
    if ('destination' in operation) values.push(operation.destination);
    if ('assetIssuer' in operation) values.push(operation.assetIssuer);
    if ('contract' in operation) {
      values.push(operation.contract, operation.blendAuthorization?.account, operation.blendAuthorization?.assetContract);
    }
    if (isDappOfferIntent(operation)) {
      addAsset(operation.selling);
      addAsset(operation.buying);
    }
    if ('sendAsset' in operation) {
      addAsset(operation.sendAsset);
      addAsset(operation.destinationAsset);
      operation.path.forEach(addAsset);
    }
    if ('poolId' in operation) {
      values.push(operation.poolId);
      operation.assets?.forEach(addAsset);
    }
    if (operation.type === 'claim-balance') {
      values.push(operation.balanceId);
      if (operation.credit) addAsset(operation.credit.asset);
    }
    if (operation.type === 'create-claimable-balance') {
      values.push(...operation.claimants);
      addAsset(operation.asset);
    }
  }
  return findReviewValueCollisions(values);
}

export function DappSignSheet(props: Props) {
  const {
    visible,
    reviewRevision = 0,
    origin,
    intent,
    authorizationIntent,
    passphraseRequired,
    failed,
    busy,
    expiresAt,
    onExpired,
    onConfirm,
    onReject,
  } = props;
  const { t } = useLocalization();
  const styles = useThemedStyles(createConnectSheetStyles);
  const secureInput = useRef<PassphraseInputHandle>(null);
  type Prompt = Readonly<{ revision: number }>;
  const [step, setStep] = useState<Prompt | undefined>(
    props.startWithPassphrase && passphraseRequired ? { revision: reviewRevision } : undefined,
  );
  const [hasPassphrase, setHasPassphrase] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const activePrompt = useRef<Prompt>(step);
  if (!visible || activePrompt.current?.revision !== reviewRevision) activePrompt.current = undefined;
  const prompt = step && activePrompt.current === step ? step : undefined;
  const batch = intent?.classicCombination?.kind === 'order-cancel-batch' ? intent.classicCombination : undefined;
  const incompleteReview =
    (batch && (
      batch.canceledOffers.length !== intent?.operations.length ||
      intent.operations.some((op, index) => op.type !== 'cancel-offer' || batch.canceledOffers[index]?.id !== op.offerId)
    )) || intent?.operations.some(
    operation =>
      ('poolId' in operation && !operation.assets) ||
      ('contract' in operation && operation.type !== 'soroban-transfer' && !operation.blendAuthorization) ||
      (operation.type === 'claim-balance' && !operation.credit) ||
      (operation.type === 'create-claimable-balance' && !operation.reserveXlm),
  );
  const fullValues = authorizationIntent
    ? findReviewValueCollisions([
        authorizationIntent.signerAddress,
        authorizationIntent.contract,
        authorizationIntent.destination,
        authorizationIntent.preimageHash,
        authorizationIntent.operation?.blendAuthorization.assetContract,
      ])
    : transactionValueCollisions(intent);
  const blend = authorizationIntent?.operation;
  const blendDetails = blend && dappOperationDetails(blend);
  const cappedWithdrawal = blend?.type === 'soroban-withdraw' || blend?.type === 'soroban-withdraw-collateral';
  const memoCheck = intent?.memoCheck;
  const memoRequired = Boolean(memoCheck?.required.length);
  const needsMemoAcknowledgement =
    !memoRequired && Boolean(memoCheck?.unchecked.length) && props.memoAcknowledged !== true;
  const expired = expiresAt !== undefined && Date.now() >= expiresAt;
  const liveReview = useRef({
    reviewRevision,
    visible,
    busy,
    memoRequired,
    needsMemoAcknowledgement,
    expiresAt,
    incompleteReview,
  });
  liveReview.current = {
    reviewRevision,
    visible,
    busy,
    memoRequired,
    needsMemoAcknowledgement,
    expiresAt,
    incompleteReview,
  };
  const canApprove = () => {
    const live = liveReview.current;
    if (!live.visible || live.reviewRevision !== reviewRevision) return false;
    if (live.expiresAt !== undefined && Date.now() >= live.expiresAt) {
      secureInput.current?.clear();
      onExpired?.();
      return false;
    }
    return !live.incompleteReview && !live.memoRequired && !live.needsMemoAcknowledgement && !live.busy;
  };
  const openPassphrase = () => {
    if (activePrompt.current || incompleteReview || !canApprove()) return;
    if (!passphraseRequired) {
      onConfirm('');
      return;
    }
    const next = { revision: reviewRevision };
    activePrompt.current = next;
    setHasPassphrase(false);
    setAttempted(false);
    setStep(next);
  };
  const submitPassphrase = () => {
    if (!prompt || activePrompt.current !== prompt || !hasPassphrase || !canApprove()) return;
    const passphrase = secureInput.current?.consume();
    setHasPassphrase(false);
    if (!passphrase) return;
    setAttempted(true);
    onConfirm(passphrase);
  };
  const backToReview = () => {
    if (!prompt || activePrompt.current !== prompt || liveReview.current.busy) return;
    activePrompt.current = undefined;
    secureInput.current?.clear();
    setHasPassphrase(false);
    setAttempted(false);
    setStep(undefined);
  };
  const reject = () => {
    if (liveReview.current.reviewRevision !== reviewRevision || activePrompt.current) return;
    secureInput.current?.clear();
    onReject();
  };
  return (
    <TransactionReviewSheet
      authorizing={!!prompt}
      busy={!!busy}
      closeLabel={t('dapps.sign.reject')}
      backLabel={t('dapps.sign.backToReview')}
      onClose={prompt ? backToReview : reject}
      visible={visible}
    >
      <ScrollView
        key={prompt ? 'passphrase' : 'review:' + reviewRevision}
        style={prompt ? styles.passphraseScroll : bottomSheetContentScrollStyle}
        contentContainerStyle={prompt ? undefined : styles.reviewBody}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {prompt ? (
          <PassphrasePrompt
            key={reviewRevision}
            visible
            embedded
            busy={busy === true}
            confirmLabel={t(busy ? 'dapps.sign.signing' : 'passphrase.prompt.sign')}
            inputRef={secureInput}
            hasValue={hasPassphrase && !expired}
            error={attempted && failed ? t('dapps.sign.retryError') : undefined}
            expiresAtUnixMs={expiresAt}
            onPresenceChange={present => {
              if (activePrompt.current === prompt) setHasPassphrase(present);
            }}
            onConfirm={submitPassphrase}
            onCancel={backToReview}
            onExpire={() => {
              if (activePrompt.current === prompt) onExpired?.();
            }}
          />
        ) : (
          <>
            <Text style={styles.message}>
              {t(authorizationIntent ? 'dapps.signAuth.title' : intent ? 'dapps.sign.title' : 'dapps.signMessage.title')}
            </Text>
            <Text selectable style={styles.origin}>
              {origin}
            </Text>
            {authorizationIntent ? (
              <>
                <Text style={styles.message}>{t('dapps.signAuth.notice')}</Text>
                {blend ? (
                  <>
                    <Text style={styles.title}>{t(blendDetails?.title ?? 'dapps.sign.supplyCollateral')}</Text>
                    {blendDetails?.warning ? <Text style={styles.hint}>{t(blendDetails.warning)}</Text> : null}
                  </>
                ) : null}
                {(
                  [
                    ['dapps.permission.network', props.network],
                    ['dapps.sign.source', authorizationIntent.signerAddress],
                    ['dapps.sign.contract', authorizationIntent.contract],
                    ['dapps.signAuth.function', authorizationIntent.functionName],
                    ['dapps.sign.destination', authorizationIntent.destination],
                    [
                      cappedWithdrawal ? 'dapps.sign.maximumAmount' : 'dapps.sign.amount',
                      stripAmountPadding(authorizationIntent.amount) + ' ' + authorizationIntent.assetCode,
                    ],
                    ['dapps.signAuth.expires', String(authorizationIntent.expiresAtLedger)],
                  ] as const
                ).map(([label, value]) => (
                  <View key={label} style={styles.card}>
                    <Text style={styles.cardLabel}>{t(label)}</Text>
                    {['dapps.sign.source', 'dapps.sign.contract', 'dapps.sign.destination'].includes(label) ? (
                      <ReviewPublicValue value={value} style={styles.cardValue} inRow forceFull={fullValues.has(value)} />
                    ) : (
                      <Text selectable style={styles.cardValue}>{value}</Text>
                    )}
                  </View>
                ))}
                {blend ? <BlendAuthorizationDetails operation={blend} /> : null}
                <ReviewDetails appearance="card">
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>{t('dapps.signAuth.nonce')}</Text>
                    <Text selectable style={styles.cardValue}>{authorizationIntent.nonce}</Text>
                  </View>
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>{t('dapps.sign.hash')}</Text>
                    <ReviewPublicValue value={authorizationIntent.preimageHash} style={styles.cardValue} inRow forceFull={fullValues.has(authorizationIntent.preimageHash)} />
                  </View>
                </ReviewDetails>
              </>
            ) : intent ? (
              <>
                <Text style={styles.message}>
                  {t(props.submitsAsset ? 'dapps.sign.addAssetNotice' : 'dapps.sign.message')}
                </Text>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>{t('dapps.permission.network')}</Text>
                  <Text style={styles.cardValue}>{props.network}</Text>
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>{t('dapps.sign.source')}</Text>
                  <ReviewPublicValue
                    value={intent.source}
                    style={styles.cardValue}
                    inRow
                    forceFull={fullValues.has(intent.source)}
                  />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>
                    {t(intent.classicCombination ? 'dapps.combination.maximumFee' : 'dapps.sign.fee')}
                  </Text>
                  <Text style={styles.cardValue}>{intent.fee} stroops</Text>
                </View>
                {intent.classicCombination ? (
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>{t('dapps.combination.totalDebit')}</Text>
                    <Text selectable style={styles.cardValue}>{stripAmountPadding(intent.classicCombination.maxDebitedXlm)} XLM</Text>
                    {intent.classicCombination.kind === 'account-funding' ? (
                      <>
                        <Text style={styles.cardLabel}>{t('dapps.combination.accountReserve')}</Text>
                        <Text selectable style={styles.cardValue}>
                          {stripAmountPadding(intent.classicCombination.fundingReservePerAccountXlm)} XLM
                        </Text>
                        <Text style={styles.hint}>{t('dapps.combination.fundingNotice')}</Text>
                      </>
                    ) : intent.classicCombination.kind === 'order-cancel-batch' ? (
                      <Text style={styles.hint}>{t('dapps.combination.cancelBatchNotice')}</Text>
                    ) : (
                      <>
                        <Text style={styles.cardLabel}>{t('dapps.combination.trustlineReserve')}</Text>
                        <Text selectable style={styles.cardValue}>{stripAmountPadding(intent.classicCombination.lockedReserveXlm)} XLM</Text>
                        <Text style={styles.hint}>{t('dapps.combination.swapNotice')}</Text>
                        {intent.classicCombination.issuerCanClawBack ? (
                          <Text style={styles.hint}>{t('dapps.combination.clawbackNotice')}</Text>
                        ) : null}
                      </>
                    )}
                  </View>
                ) : null}
                {intent.memo !== null ? (
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>{t('dapps.sign.memo') + ' · ' + t('send.memo.type.' + (intent.memoType ?? 'text'))}</Text>
                    <Text selectable style={styles.cardValue}>{intent.memo}</Text>
                  </View>
                ) : null}
                {intent.timeBounds ? (
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>{t('dapps.sign.timeBounds')}</Text>
                    <Text selectable style={styles.cardValue}>
                      {intent.timeBounds.minTime} – {intent.timeBounds.maxTime}
                    </Text>
                  </View>
                ) : null}
                {intent.operations.map((operation, index) => {
                  if (isDappOfferIntent(operation)) {
                    const buy = operation.side === 'buy';
                    const unit = buy ? operation.buying : operation.selling;
                    const quote = buy ? operation.selling : operation.buying;
                    const old = batch ? batch.canceledOffers[index] : intent.reviewedOffer;
                    const sellingName = assetName(operation.selling);
                    const buyingName = assetName(operation.buying);
                    const quantityAsset = (asset: DappPathAsset) =>
                      operation.selling.code === operation.buying.code ? assetName(asset) : asset.code;
                    const cancelling = operation.type === 'cancel-offer';
                    const heading = cancelling
                      ? 'dapps.sign.offerCancel'
                      : operation.type === 'update-offer'
                        ? buy
                          ? 'dapps.sign.offerUpdateBuy'
                          : 'dapps.sign.offerUpdateSell'
                        : operation.passive
                          ? 'dapps.sign.offerPassive'
                          : buy
                            ? 'dapps.sign.offerBuy'
                            : 'dapps.sign.offerSell';
                    return (
                      <View key={index} style={styles.sheet}>
                        <Text style={styles.title}>{t(heading)}{batch ? ' ' + (index + 1) : ''}</Text>
                        {operation.offerId ? (
                          <Text selectable style={styles.cardValue}>
                            {t('dapps.sign.offerId')}: {operation.offerId}
                          </Text>
                        ) : null}
                        <ReviewPublicValue value={t('dapps.sign.offerSelling') + ': ' + sellingName} style={styles.cardValue} forceFull={hasReviewValueCollision(sellingName, fullValues)} />
                        <ReviewPublicValue value={t('dapps.sign.offerBuying') + ': ' + buyingName} style={styles.cardValue} forceFull={hasReviewValueCollision(buyingName, fullValues)} />
                        {old ? (
                          <ReviewPublicValue
                            value={t('dapps.sign.offerCurrent') + ': ' + stripAmountPadding(old.amount) + ' ' + quantityAsset(operation.selling) + ' · ' + old.price.n + '/' + old.price.d + ' ' + quantityAsset(operation.buying) + ' / ' + quantityAsset(operation.selling)}
                            style={styles.cardValue}
                            forceFull={hasReviewValueCollision(quantityAsset(operation.selling), fullValues) || hasReviewValueCollision(quantityAsset(operation.buying), fullValues)}
                          />
                        ) : null}
                        {!cancelling ? (
                          <>
                            <ReviewPublicValue value={t('dapps.sign.amount') + ': ' + stripAmountPadding(operation.amount) + ' ' + quantityAsset(unit)} style={styles.cardValue} forceFull={hasReviewValueCollision(quantityAsset(unit), fullValues)} />
                            <ReviewPublicValue value={t('dapps.sign.offerPrice') + ': ' + operation.price.n + '/' + operation.price.d + ' ' + quantityAsset(quote) + ' / ' + quantityAsset(unit)} style={styles.cardValue} forceFull={hasReviewValueCollision(quantityAsset(quote), fullValues) || hasReviewValueCollision(quantityAsset(unit), fullValues)} />
                          </>
                        ) : null}
                      </View>
                    );
                  }
                  if ('sendAsset' in operation) {
                    const strictSend = operation.type === 'path-payment-strict-send';
                    return (
                      <View key={index} style={styles.sheet}>
                        <Text style={styles.title}>
                          {t('dapps.sign.pathPayment')} {index + 1}
                        </Text>
                        <ReviewPublicValue
                          value={t('dapps.sign.destination') + ': ' + operation.destination}
                          style={styles.cardValue}
                          forceFull={fullValues.has(operation.destination)}
                        />
                        <ReviewPublicValue value={t(strictSend ? 'dapps.sign.exactSend' : 'dapps.sign.maximumSend') + ': ' + stripAmountPadding(operation.sendAmount) + ' ' + assetName(operation.sendAsset)} style={styles.cardValue} forceFull={hasReviewValueCollision(assetName(operation.sendAsset), fullValues)} />
                        <ReviewPublicValue value={t(strictSend ? 'dapps.sign.minimumReceive' : 'dapps.sign.exactReceive') + ': ' + stripAmountPadding(operation.destinationAmount) + ' ' + assetName(operation.destinationAsset)} style={styles.cardValue} forceFull={hasReviewValueCollision(assetName(operation.destinationAsset), fullValues)} />
                        <ReviewPublicValue value={t('dapps.sign.intermediateAssets') + ': ' + (operation.path.length === 0 ? t('dapps.sign.none') : operation.path.map(assetName).join(' → '))} style={styles.cardValue} forceFull={operation.path.some(asset => asset.issuer !== undefined && fullValues.has(asset.issuer))} />
                      </View>
                    );
                  }
                  const details = dappOperationDetails(operation);
                  if (details) {
                    return (
                      <View key={index} style={styles.sheet}>
                        <Text style={styles.title}>
                          {t(details.title)} {index + 1}
                        </Text>
                        {details.warning ? <Text style={styles.hint}>{t(details.warning)}</Text> : null}
                        {details.rows.map(([label, value], row) => (
                          <Text key={row} selectable style={styles.cardValue}>
                            {t(label)}
                            {value.length ? `: ${value}` : null}
                          </Text>
                        ))}
                        {'contract' in operation ? <BlendAuthorizationDetails operation={operation} /> : null}
                      </View>
                    );
                  }
                  if (!('assetCode' in operation)) return null;
                  return (
                    <View key={index} style={styles.sheet}>
                      <Text style={styles.title}>
                        {t(
                          operation.type === 'change-trust'
                            ? 'dapps.sign.addTrustline'
                            : operation.type === 'remove-trust'
                              ? 'dapps.sign.removeTrustline'
                              : operation.type === 'create-account'
                                ? 'dapps.sign.createAccount'
                                : operation.type === 'soroban-supply-collateral'
                                  ? 'dapps.sign.supplyCollateral'
                                  : operation.type === 'soroban-transfer'
                                    ? 'dapps.sign.contractTransfer'
                                    : 'dapps.sign.payment',
                        )}{' '}
                        {index + 1}
                      </Text>
                      {'contract' in operation ? (
                        <ReviewPublicValue value={t('dapps.sign.contract') + ': ' + operation.contract} style={styles.cardValue} forceFull={fullValues.has(operation.contract)} />
                      ) : null}
                      {'limit' in operation ? (
                        <>
                          {operation.type === 'change-trust' ? (
                            <Text style={styles.hint}>{t('dapps.sign.trustlineReserve')}</Text>
                          ) : null}
                          <Text selectable style={styles.cardValue}>
                            {t('dapps.sign.trustlineLimit')}: {stripAmountPadding(operation.limit)}
                          </Text>
                        </>
                      ) : (
                        <>
                          <ReviewPublicValue
                          value={t('dapps.sign.destination') + ': ' + operation.destination}
                          style={styles.cardValue}
                          forceFull={fullValues.has(operation.destination)}
                        />
                          <Text selectable style={styles.cardValue}>
                            {t('dapps.sign.amount')}: {stripAmountPadding(operation.amount)}
                          </Text>
                        </>
                      )}
                      <Text selectable style={styles.cardValue}>
                        {t('dapps.sign.asset')}: {operation.assetCode}
                      </Text>
                      {operation.assetIssuer ? (
                        <ReviewPublicValue value={t('dapps.sign.issuer') + ': ' + operation.assetIssuer} style={styles.cardValue} forceFull={fullValues.has(operation.assetIssuer)} />
                      ) : null}
                      {'contract' in operation ? <BlendAuthorizationDetails operation={operation} /> : null}
                    </View>
                  );
                })}
                <ReviewDetails appearance="card">
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>{t('dapps.sign.sequence')}</Text>
                    <Text selectable style={styles.cardValue}>{intent.sequence}</Text>
                  </View>
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>{t('dapps.sign.hash')}</Text>
                    <ReviewPublicValue value={intent.hash} style={styles.cardValue} inRow forceFull={fullValues.has(intent.hash)} />
                  </View>
                  {intent.memo === null ? (
                    <View style={styles.card}>
                      <Text style={styles.cardLabel}>{t('dapps.sign.memo')}</Text>
                      <Text style={styles.cardValue}>{t('dapps.sign.none')}</Text>
                    </View>
                  ) : null}
                </ReviewDetails>
              </>
            ) : (
              <>
                <Text style={styles.message}>{t('dapps.signMessage.notice')}</Text>
                {'address' in props ? <ReviewPublicValue value={props.address} style={styles.cardValue} /> : null}
                <Text selectable style={styles.cardValue}>
                  {props.network}
                </Text>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>{t('dapps.signMessage.payload')}</Text>
                  <Text selectable style={styles.cardValue}>
                    {JSON.stringify(props.message)}
                  </Text>
                </View>
              </>
            )}
            {memoCheck ? (
              <View style={styles.memoWarning}>
                {memoRequired ? (
                  <>
                    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.memoWarningText}>
                      {t('dapps.sign.memoRequired')}
                    </Text>
                    {memoCheck.required.map(address => (
                      <Text key={address} selectable style={styles.cardValue}>
                        {address}
                      </Text>
                    ))}
                  </>
                ) : null}
                {memoCheck.unchecked.length ? (
                  <>
                    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.memoWarningText}>
                      {t('dapps.sign.memoUnchecked')}
                    </Text>
                    {memoCheck.unchecked.map(address => (
                      <Text key={address} selectable style={styles.cardValue}>
                        {address}
                      </Text>
                    ))}
                  </>
                ) : null}
                {needsMemoAcknowledgement ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy === true || expired }}
                    disabled={busy === true || expired}
                    onPress={props.onAcknowledgeMemo}
                    style={[styles.action, styles.secondary]}
                  >
                    <Text style={[styles.actionText, styles.secondaryText]}>{t('dapps.sign.acknowledgeMemo')}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {failed && !passphraseRequired ? (
              <Text accessibilityRole="alert" style={styles.memoWarningText}>
                {t('dapps.sign.retryError')}
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
      {!prompt ? (
        <View style={[styles.actions, styles.reviewFooter]}>
          <Pressable accessibilityRole="button" disabled={busy === true} onPress={reject} style={[styles.action, styles.secondary]}>
            <Text style={[styles.actionText, styles.secondaryText]}>{t('dapps.sign.reject')}</Text>
          </Pressable>
          {!memoRequired ? (
            <View style={styles.continueAction}>
              <NativeButton
                label={t('passphrase.review.continue')}
                disabled={busy === true || expired || needsMemoAcknowledgement || incompleteReview === true}
                onPress={openPassphrase}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </TransactionReviewSheet>
  );
}
