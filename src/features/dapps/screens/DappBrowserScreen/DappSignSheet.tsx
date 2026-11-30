import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BottomSheet } from '@ui/components';
import { useThemedStyles } from '@ui/theme';

import type {
  DappPathAsset,
  DappTransactionIntent,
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
  const [hasPassphrase, setHasPassphrase] = useState(false);
  const memoCheck = intent?.memoCheck;
  const memoRequired = Boolean(memoCheck?.required.length);
  const needsMemoAcknowledgement =
    !memoRequired && Boolean(memoCheck?.unchecked.length) && props.memoAcknowledged !== true;
  const expired = expiresAt !== undefined && Date.now() >= expiresAt;
  const confirm = () => {
    // A delayed press must not consume a passphrase for an expired native callback.
    if (expiresAt !== undefined && Date.now() >= expiresAt) {
      secureInput.current?.clear();
      onExpired?.();
      return;
    }
    if (memoRequired || needsMemoAcknowledgement || busy || (passphraseRequired && !hasPassphrase)) return;
    onConfirm(secureInput.current?.consume() ?? '');
  };
  const reject = () => {
    secureInput.current?.clear();
    onReject();
  };
  return (
    <BottomSheet
      avoidAndroidKeyboard={passphraseRequired}
      closeLabel={t('dapps.sign.reject')}
      onClose={reject}
      visible={visible}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.sheet}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Text style={styles.title}>
          {t(authorizationIntent ? 'dapps.signAuth.title' : intent ? 'dapps.sign.title' : 'dapps.signMessage.title')}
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
              <Text style={styles.cardLabel}>{t('dapps.sign.memo')}</Text>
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
                      {operation.path.length === 0 ? t('dapps.sign.none') : operation.path.map(assetName).join(' → ')}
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
        {!memoRequired ? (
          <>
            <SwapPassphraseInput
              ref={secureInput}
              disabled={!passphraseRequired || busy === true || expired || needsMemoAcknowledgement}
              hint={t('dapps.sign.passphraseRequired')}
              label={t('dapps.sign.passphrase')}
              onPresenceChange={setHasPassphrase}
              style={styles.passphraseInput}
            />
            {passphraseRequired ? <Text style={styles.hint}>{t('dapps.sign.passphraseRequired')}</Text> : null}
          </>
        ) : null}
        {failed ? <Text style={styles.hint}>{t('dapps.sign.retryError')}</Text> : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={reject} style={[styles.action, styles.secondary]}>
            <Text style={[styles.actionText, styles.secondaryText]}>{t('dapps.sign.reject')}</Text>
          </Pressable>
          {!memoRequired ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy === true || expired || needsMemoAcknowledgement || (passphraseRequired && !hasPassphrase)}
              onPress={confirm}
              style={styles.action}
            >
              <Text style={styles.actionText}>{t('dapps.sign.confirm')}</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
