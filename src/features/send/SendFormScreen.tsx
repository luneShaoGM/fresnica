import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { AssetPicker } from '../assets/AssetPicker';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Screen } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { SelectField } from '@ui/components/SelectField';

import type { BalanceAsset, BalanceLine } from '../../capabilities/balance/types';
import type { StellarPaymentMemo } from '../../capabilities/stellar/types';
import { useLocalization } from '../../locale';
import { useAppTheme, useThemedStyles } from '../../ui/theme';
import { sendAmountError, sendAssetKey } from './sendProductFlow';
import { sendAssetAvailability } from '../assets/assetSelection';
import { createSendFormStyles } from './styles';

type Props = Readonly<{
  step: 'details' | 'recipient';
  active?: boolean;
  accountLabel: string;
  payerPicker?: React.ReactNode;
  fiatEntry?: React.ReactNode;
  onMax?: () => void;
  requestMessage?: string;
  balances: readonly BalanceLine[];
  nativeAvailable: string;
  canPayFee: boolean;
  selectedAsset: BalanceAsset;
  destination: string;
  amount: string;
  memoType: 'none' | StellarPaymentMemo['type'];
  memoValue: string;
  building: boolean;
  balanceRefresh?: 'idle' | 'checking' | 'failed';
  onRefreshBalance?: () => void;
  error?: string;
  onSelectAsset: (asset: BalanceAsset) => void;
  onChangeDestination: (value: string) => void;
  onChangeAmount: (value: string) => void;
  onSelectMemoType: (type: 'none' | StellarPaymentMemo['type']) => void;
  onChangeMemoValue: (value: string) => void;
  onChooseRecipient?: () => void;
  onScanRecipient?: () => void;
  onContinue: () => void;
}>;

export function SendEntryScreen({
  children,
  onBack,
  onCancel,
}: React.PropsWithChildren<Readonly<{ onBack?: () => void; onCancel: () => void }>>) {
  const { t } = useLocalization();

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        title={t(onBack ? 'send.step.recipient' : 'nav.send')}
        backLabel={t(onBack ? 'common.back' : 'common.cancel')}
        onBack={onBack ?? onCancel}
        close={!onBack}
        action={onBack ? { label: t('common.cancel'), onPress: onCancel } : undefined}
      />
      {children}
    </Screen>
  );
}

export function SendFormScreen({
  step,
  active = true,
  accountLabel,
  payerPicker,
  fiatEntry,
  onMax,
  requestMessage,
  balances,
  nativeAvailable,
  canPayFee,
  selectedAsset,
  destination,
  amount,
  memoType,
  memoValue,
  building,
  balanceRefresh = 'idle',
  onRefreshBalance,
  error,
  onSelectAsset,
  onChangeDestination,
  onChangeAmount,
  onSelectMemoType,
  onChangeMemoValue,
  onChooseRecipient,
  onScanRecipient,
  onContinue,
}: Props) {
  const theme = useAppTheme();
  const { t } = useLocalization();
  const styles = useThemedStyles(createSendFormStyles);
  const selectedBalance = balances.find(line => sendAssetKey(line.asset) === sendAssetKey(selectedAsset));
  const availability = sendAssetAvailability(selectedBalance);
  const blockedReason = availability.blockedReason
    ? t(`assets.availability.send.${availability.blockedReason}`)
    : undefined;
  const amountError = sendAmountError(
    amount,
    selectedAsset.kind === 'native' ? nativeAvailable : availability.available,
    canPayFee,
  );
  const amountMessage = !blockedReason && amountError && (amount.trim() !== '' || amountError !== 'send.step.amountInvalid')
    ? t(amountError)
    : undefined;
  const canRecheckBalance =
    balanceRefresh !== 'idle' || blockedReason !== undefined ||
    (amountError !== undefined && amountError !== 'send.step.amountInvalid');
  const continueDisabled = building || !active || canRecheckBalance || amountError !== undefined;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {step === 'details' && payerPicker ? <View style={styles.memoPicker}>{payerPicker}</View> : (
          <Text numberOfLines={1} style={styles.fromLabel}>
            {t('send.form.from', { account: accountLabel })}
          </Text>
        )}

        {step === 'details' ? (
          <>
            <Text style={styles.sectionLabel}>{t('send.form.asset')}</Text>
            <View style={styles.assetPicker}>
              <AssetPicker
                balances={balances}
                selectedAsset={selectedAsset}
                disabled={building || !active}
                onSelect={onSelectAsset}
                label={t('assets.picker.title')}
                purpose="send"
                nativeSendAvailable={nativeAvailable}
              />
            </View>

            <Text style={styles.sectionLabel}>{t('send.form.amount')}</Text>
            <View style={styles.amountBox}>
              <TextInput
                accessibilityLabel={t('send.form.amount')}
                editable={!building}
                keyboardType="decimal-pad"
                onChangeText={onChangeAmount}
                placeholder="0"
                placeholderTextColor={theme.colors.textTertiary}
                style={styles.amountInput}
                value={amount}
              />
              <Text style={styles.amountAsset}>{selectedAsset.code}</Text>
              {onMax ? (
                <NativeButton
                  label={t('swap.form.max')}
                  variant="quiet"
                  disabled={building || !active || balanceRefresh === 'checking'}
                  onPress={onMax}
                />
              ) : null}
            </View>
            <Text style={styles.fieldHint}>{t('send.form.amountHint')}</Text>
            {fiatEntry}
          </>
        ) : (
          <>
            <Text style={styles.recipientSummary}>
              {amount} {selectedAsset.code}
            </Text>
            <Text style={styles.sectionLabel}>{t('send.step.recipient')}</Text>
            <View style={styles.fieldBox}>
              <TextInput
                accessibilityLabel={t('send.step.recipient')}
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!building}
                onChangeText={onChangeDestination}
                placeholder={t('send.form.destinationPlaceholder')}
                placeholderTextColor={theme.colors.textTertiary}
                style={styles.fieldInput}
                value={destination}
              />
            </View>
            {onChooseRecipient || onScanRecipient ? (
              <View style={styles.recipientActions}>
                {onChooseRecipient ? (
                  <NativeButton
                    label={t('send.recipient.chooseFrom')}
                    variant="secondary"
                    disabled={building || !active}
                    onPress={() => {
                      if (active && !building) onChooseRecipient();
                    }}
                  />
                ) : null}
                {onScanRecipient ? (
                  <NativeButton
                    label={t('contacts.scan.open')}
                    variant="quiet"
                    disabled={building || !active}
                    onPress={() => {
                      if (active && !building) onScanRecipient();
                    }}
                  />
                ) : null}
              </View>
            ) : null}

            <View style={styles.memoPicker}>
              <SelectField
                label={t('send.form.memo')}
                value={memoType}
                options={(['none', 'text', 'id', 'hash', 'return'] as const).map(type => ({
                  value: type,
                  label: t(`send.memo.type.${type}`),
                }))}
                disabled={building || !active}
                onValueChange={type => {
                  if (!building && active && type !== memoType) onSelectMemoType(type);
                }}
              />
            </View>
            {memoType !== 'none' ? (
              <>
                <View style={styles.fieldBox}>
                  <TextInput
                    accessibilityLabel={t(`send.memo.input.${memoType}`)}
                    autoCapitalize={memoType === 'hash' || memoType === 'return' ? 'characters' : 'none'}
                    autoCorrect={false}
                    editable={!building}
                    keyboardType={memoType === 'id' ? 'number-pad' : 'default'}
                    onChangeText={onChangeMemoValue}
                    placeholder={t(`send.memo.placeholder.${memoType}`)}
                    placeholderTextColor={theme.colors.textTertiary}
                    style={styles.fieldInput}
                    value={memoValue}
                  />
                </View>
                <Text style={styles.fieldHint}>{t(`send.memo.hint.${memoType}`)}</Text>
              </>
            ) : null}

            {requestMessage ? (
              <View>
                <Text style={styles.sectionLabel}>{t('send.request.context')}</Text>
                <Text style={styles.fieldHint}>{t('send.request.untrusted')}</Text>
                <Text selectable style={styles.fieldHint}>
                  {requestMessage}
                </Text>
              </View>
            ) : null}
          </>
        )}
        {blockedReason ? <Text style={styles.fieldHint}>{blockedReason}</Text> : null}
        {balanceRefresh === 'failed' || amountMessage || error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {balanceRefresh === 'failed' ? t('send.blocked.loadErrorTitle') : amountMessage ?? error}
          </Text>
        ) : null}
        {onRefreshBalance && canRecheckBalance ? (
          <NativeButton
            label={t(balanceRefresh === 'checking' ? 'send.step.checkingBalance' : 'send.step.recheckBalance')}
            variant="quiet"
            disabled={building || !active || balanceRefresh === 'checking'}
            onPress={onRefreshBalance}
          />
        ) : null}
      </ScrollView>

      <View style={styles.bottomBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: continueDisabled }}
          accessibilityHint={blockedReason ?? amountMessage}
          disabled={continueDisabled}
          onPress={() => {
            if (!continueDisabled) onContinue();
          }}
          style={({ pressed }) => [
            styles.reviewButton,
            continueDisabled ? styles.reviewButtonDisabled : undefined,
            pressed ? styles.pressed : undefined,
          ]}
        >
          <Text style={styles.reviewButtonText}>
            {building
              ? t('send.step.preparing')
              : t(step === 'details' ? 'send.step.toRecipient' : 'send.step.toSummary')}
          </Text>
        </Pressable>
      </View>
    </>
  );
}
