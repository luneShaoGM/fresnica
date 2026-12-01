import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BottomSheet } from '@ui/components';
import { useThemedStyles } from '@ui/theme';

import {
  isDappOfferIntent,
  type DappPathAsset,
  type DappTransactionIntent,
} from '../../../../capabilities/dapp-interaction/dappTransactionIntent';
import { SwapPassphraseInput, type SwapPassphraseInputHandle } from '../../../swap/SwapPassphraseInput';
import { useLocalization } from '../../../../locale';
import { createConnectSheetStyles } from './connectStyles';

import type { DappAuthorizationIntent } from '../../../../capabilities/dapp-interaction/dappAuthorizationSigner';

function assetName(asset: DappPathAsset): string {
  return asset.issuer ? `${asset.code} · ${asset.issuer}` : asset.code;
}

type Props = Readonly<{
  visible: boolean;
  reviewRevision?: number;
  origin: string;
  passphraseRequired: boolean;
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
  const secureInput = useRef<SwapPassphraseInputHandle>(null);
  type Prompt = Readonly<{ revision: number }>;
  const [step, setStep] = useState<Prompt>();
  const [hasPassphrase, setHasPassphrase] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const activePrompt = useRef<Prompt>(undefined);
  if (!visible || activePrompt.current?.revision !== reviewRevision) activePrompt.current = undefined;
  const prompt = step && activePrompt.current === step ? step : undefined;
  const memoCheck = intent?.memoCheck;
  const memoRequired = Boolean(memoCheck?.required.length);
  const needsMemoAcknowledgement =
    !memoRequired && Boolean(memoCheck?.unchecked.length) && props.memoAcknowledged !== true;
  const expired = expiresAt !== undefined && Date.now() >= expiresAt;
  const liveReview = useRef({ reviewRevision, visible, busy, memoRequired, needsMemoAcknowledgement, expiresAt });
  liveReview.current = { reviewRevision, visible, busy, memoRequired, needsMemoAcknowledgement, expiresAt };
  const canApprove = () => {
    const live = liveReview.current;
    if (!live.visible || live.reviewRevision !== reviewRevision) return false;
    if (live.expiresAt !== undefined && Date.now() >= live.expiresAt) {
      secureInput.current?.clear();
      onExpired?.();
      return false;
    }
    return !live.memoRequired && !live.needsMemoAcknowledgement && !live.busy;
  };
  const openPassphrase = () => {
    if (activePrompt.current || !canApprove()) return;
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
    <BottomSheet
      avoidAndroidKeyboard
      closeLabel={t(prompt ? 'dapps.sign.backToReview' : 'dapps.sign.reject')}
      onClose={prompt ? backToReview : reject}
      visible={visible}
    >
      <ScrollView
        key={prompt ? 'passphrase' : 'review'}
        style={styles.scroll}
        contentContainerStyle={styles.sheet}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {prompt ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>
              {t('dapps.sign.passphrase')}
            </Text>
            <Text style={styles.message}>{t('dapps.sign.passphraseRequired')}</Text>
            <SwapPassphraseInput
              key={reviewRevision}
              ref={secureInput}
              autoFocus
              disabled={busy === true || expired}
              hint={t('dapps.sign.passphraseRequired')}
              label={t('dapps.sign.passphrase')}
              onPresenceChange={present => {
                if (activePrompt.current === prompt) setHasPassphrase(present);
              }}
              style={styles.passphraseInput}
            />
            {attempted && failed ? (
              <Text accessibilityRole="alert" style={styles.hint}>
                {t('dapps.sign.retryError')}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                disabled={busy === true}
                onPress={backToReview}
                style={[styles.action, styles.secondary]}
              >
                <Text style={[styles.actionText, styles.secondaryText]}>{t('dapps.sign.backToReview')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ busy: busy === true, disabled: busy === true || expired || !hasPassphrase }}
                disabled={busy === true || expired || !hasPassphrase}
                onPress={submitPassphrase}
                style={styles.action}
              >
                <Text accessibilityLiveRegion="polite" style={styles.actionText}>
                  {t(busy ? 'dapps.sign.signing' : 'dapps.sign.confirm')}
                </Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.title}>
              {t(
                authorizationIntent ? 'dapps.signAuth.title' : intent ? 'dapps.sign.title' : 'dapps.signMessage.title',
              )}
            </Text>
            <Text selectable style={styles.origin}>
              {origin}
            </Text>
            {authorizationIntent ? (
              <>
                <Text style={styles.message}>{t('dapps.signAuth.notice')}</Text>
                {(
                  [
                    ['dapps.permission.network', props.network],
                    ['dapps.sign.source', authorizationIntent.signerAddress],
                    ['dapps.sign.contract', authorizationIntent.contract],
                    ['dapps.signAuth.function', authorizationIntent.functionName],
                    ['dapps.sign.destination', authorizationIntent.destination],
                    ['dapps.sign.amount', authorizationIntent.amount + ' ' + authorizationIntent.assetCode],
                    ['dapps.signAuth.nonce', authorizationIntent.nonce],
                    ['dapps.signAuth.expires', String(authorizationIntent.expiresAtLedger)],
                    ['dapps.sign.hash', authorizationIntent.preimageHash],
                  ] as const
                ).map(([label, value]) => (
                  <View key={label} style={styles.card}>
                    <Text style={styles.cardLabel}>{t(label)}</Text>
                    <Text selectable style={styles.cardValue}>
                      {value}
                    </Text>
                  </View>
                ))}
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
                  <Text selectable style={styles.cardValue}>
                    {intent.source}
                  </Text>
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>{t('dapps.sign.sequence')}</Text>
                  <Text selectable style={styles.cardValue}>
                    {intent.sequence}
                  </Text>
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>{t('dapps.sign.fee')}</Text>
                  <Text style={styles.cardValue}>{intent.fee} stroops</Text>
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>
                    {t('dapps.sign.memo')}
                    {intent.memo === null ? '' : ' · ' + t(`send.memo.type.${intent.memoType ?? 'text'}`)}
                  </Text>
                  <Text selectable style={styles.cardValue}>
                    {intent.memo ?? t('dapps.sign.none')}
                  </Text>
                </View>
                {intent.timeBounds ? (
                  <View style={styles.card}>
                    <Text style={styles.cardLabel}>{t('dapps.sign.timeBounds')}</Text>
                    <Text selectable style={styles.cardValue}>
                      {intent.timeBounds.minTime} – {intent.timeBounds.maxTime}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>{t('dapps.sign.hash')}</Text>
                  <Text selectable style={styles.cardValue}>
                    {intent.hash}
                  </Text>
                </View>
                {intent.operations.map((operation, index) => {
                  if (isDappOfferIntent(operation)) {
                    const buy = operation.side === 'buy';
                    const unit = buy ? operation.buying : operation.selling;
                    const quote = buy ? operation.selling : operation.buying;
                    const old = intent.reviewedOffer;
                    const cancelling = operation.type === 'cancel-offer';
                    const heading = cancelling
                      ? 'dapps.sign.offerCancel'
                      : operation.type === 'update-offer'
                        ? buy
                          ? 'dapps.sign.offerUpdateBuy'
                          : 'dapps.sign.offerUpdateSell'
                        : buy
                          ? 'dapps.sign.offerBuy'
                          : 'dapps.sign.offerSell';
                    return (
                      <View key={index} style={styles.sheet}>
                        <Text style={styles.title}>{t(heading)}</Text>
                        {operation.offerId ? (
                          <Text selectable style={styles.cardValue}>
                            {t('dapps.sign.offerId')}: {operation.offerId}
                          </Text>
                        ) : null}
                        <Text selectable style={styles.cardValue}>
                          {t('dapps.sign.offerSelling')}: {assetName(operation.selling)}
                        </Text>
                        <Text selectable style={styles.cardValue}>
                          {t('dapps.sign.offerBuying')}: {assetName(operation.buying)}
                        </Text>
                        {old ? (
                          <Text selectable style={styles.cardValue}>
                            {t('dapps.sign.offerCurrent')}: {old.amount} {assetName(operation.selling)} · {old.price.n}/
                            {old.price.d} {assetName(operation.buying)} / {assetName(operation.selling)}
                          </Text>
                        ) : null}
                        {!cancelling ? (
                          <>
                            <Text selectable style={styles.cardValue}>
                              {t('dapps.sign.amount')}: {operation.amount} {assetName(unit)}
                            </Text>
                            <Text selectable style={styles.cardValue}>
                              {t('dapps.sign.offerPrice')}: {operation.price.n}/{operation.price.d} {assetName(quote)} /{' '}
                              {assetName(unit)}
                            </Text>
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
                        <Text selectable style={styles.cardValue}>
                          {t('dapps.sign.destination')}: {operation.destination}
                        </Text>
                        <Text selectable style={styles.cardValue}>
                          {t(strictSend ? 'dapps.sign.exactSend' : 'dapps.sign.maximumSend')}: {operation.sendAmount}{' '}
                          {assetName(operation.sendAsset)}
                        </Text>
                        <Text selectable style={styles.cardValue}>
                          {t(strictSend ? 'dapps.sign.minimumReceive' : 'dapps.sign.exactReceive')}:{' '}
                          {operation.destinationAmount} {assetName(operation.destinationAsset)}
                        </Text>
                        <Text selectable style={styles.cardValue}>
                          {t('dapps.sign.intermediateAssets')}:{' '}
                          {operation.path.length === 0
                            ? t('dapps.sign.none')
                            : operation.path.map(assetName).join(' → ')}
                        </Text>
                      </View>
                    );
                  }
                  return (
                    <View key={index} style={styles.sheet}>
                      <Text style={styles.title}>
                        {t(
                          operation.type === 'change-trust'
                            ? 'dapps.sign.addTrustline'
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
                        <Text selectable style={styles.cardValue}>
                          {t('dapps.sign.contract')}: {operation.contract}
                        </Text>
                      ) : null}
                      {operation.type === 'change-trust' ? (
                        <>
                          <Text style={styles.hint}>{t('dapps.sign.trustlineReserve')}</Text>
                          <Text selectable style={styles.cardValue}>
                            {t('dapps.sign.trustlineLimit')}: {operation.limit}
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text selectable style={styles.cardValue}>
                            {t('dapps.sign.destination')}: {operation.destination}
                          </Text>
                          <Text selectable style={styles.cardValue}>
                            {t('dapps.sign.amount')}: {operation.amount}
                          </Text>
                        </>
                      )}
                      <Text selectable style={styles.cardValue}>
                        {t('dapps.sign.asset')}: {operation.assetCode}
                      </Text>
                      {operation.assetIssuer ? (
                        <Text selectable style={styles.cardValue}>
                          {t('dapps.sign.issuer')}: {operation.assetIssuer}
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </>
            ) : (
              <>
                <Text style={styles.message}>{t('dapps.signMessage.notice')}</Text>
                <Text selectable style={styles.cardValue}>
                  {'address' in props ? props.address : undefined}
                </Text>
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
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" onPress={reject} style={[styles.action, styles.secondary]}>
                <Text style={[styles.actionText, styles.secondaryText]}>{t('dapps.sign.reject')}</Text>
              </Pressable>
              {!memoRequired ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy === true || expired || needsMemoAcknowledgement}
                  onPress={openPassphrase}
                  style={styles.action}
                >
                  <Text style={styles.actionText}>{t('dapps.sign.confirm')}</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>
    </BottomSheet>
  );
}
