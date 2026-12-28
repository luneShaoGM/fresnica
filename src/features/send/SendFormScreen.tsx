import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { AssetPicker } from '../assets/AssetPicker';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Screen } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { AppIcon } from '@ui/components/AppIcon';
import { SelectField } from '@ui/components/SelectField';

import type { BalanceAsset, BalanceLine } from '../../capabilities/balance/types';
import type { StellarPaymentMemo } from '../../capabilities/stellar/types';
import { useLocalization } from '../../locale';
import { useAppTheme, useThemedStyles } from '../../ui/theme';
import { maxSendAmount, sendAmountError, sendAssetKey } from './sendProductFlow';
import { sendAssetAvailability } from '../assets/assetSelection';
import { stripAmountPadding } from '@ui/formatDisplayAmount';
import { createSendFormStyles } from './styles';
import { SendPayerCard } from './SendPayerCard';

type Props = Readonly<{
  active?: boolean;
  accountLabel: string;
  accountAddress: string;
  fullPayerAddress?: boolean;
  recipientCard?: React.ReactNode;
  payerPicker?: React.ReactNode;
  onMax?: () => void;
  requestMessage?: string;
  balances: readonly BalanceLine[];
  nativeAvailable?: string;
  canPayFee: boolean;
  entryBalance?: 'loading' | 'failed' | 'ready';
  selectedAsset: BalanceAsset;
  destination: string;
  recipientError?: string;
  onBlurRecipient?: () => void;
  amount: string;
  memoType: 'none' | StellarPaymentMemo['type'];
  memoValue: string;
  memoCollapsed?: boolean;
  onToggleMemo: () => void;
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

export function SendEntryScreen({ children, onCancel }: React.PropsWithChildren<Readonly<{ onCancel: () => void }>>) {
  const { t } = useLocalization();

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        title={t('nav.send')}
        backLabel={t('common.back')}
        onBack={onCancel}
        iconStyle="lucide"
        contentAligned
      />
      {children}
    </Screen>
  );
}

export function SendFormScreen({
  active = true,
  accountLabel,
  accountAddress,
  fullPayerAddress,
  payerPicker,
  recipientCard,
  onMax,
  requestMessage,
  balances,
  nativeAvailable,
  canPayFee,
  entryBalance = 'ready',
  selectedAsset,
  destination,
  recipientError,
  onBlurRecipient,
  amount,
  memoType,
  memoValue,
  memoCollapsed = false,
  onToggleMemo,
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
  const balancePending = entryBalance !== 'ready';
  const balanceStatus = balancePending
    ? t(entryBalance === 'loading' ? 'send.step.checkingBalance' : 'send.blocked.loadErrorTitle')
    : undefined;
  const blockedReason =
    !balancePending && availability.blockedReason
      ? t(`assets.availability.send.${availability.blockedReason}`)
      : undefined;
  const spendable = selectedAsset.kind === 'native' ? nativeAvailable : availability.available;
  const amountError = balancePending ? undefined : sendAmountError(amount, spendable, canPayFee);
  const maxDisabled =
    building ||
    !active ||
    balancePending ||
    balanceRefresh !== 'idle' ||
    nativeAvailable === undefined ||
    maxSendAmount({ balances, nativeAvailable, canPayFee }, selectedAsset) === undefined;
  const amountMessage =
    !blockedReason && amountError && (amount.trim() !== '' || amountError !== 'send.step.amountInvalid')
      ? t(amountError)
      : undefined;
  const canRecheckBalance =
    balanceRefresh !== 'idle' ||
    blockedReason !== undefined ||
    (amountError !== undefined && amountError !== 'send.step.amountInvalid');
  const memoExpanded = memoType !== 'none' && !memoCollapsed;
  const destinationError = recipientError;
  const recipientMissing = destination.trim() === '';
  const continueDisabled =
    building ||
    !active ||
    balancePending ||
    canRecheckBalance ||
    amountError !== undefined ||
    recipientMissing ||
    !!destinationError;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.sectionLabel}>{t('send.review.from')}</Text>
        <View style={styles.payerField}>
          {payerPicker ? (
            payerPicker
          ) : (
            <SendPayerCard
              name={accountLabel}
              address={accountAddress}
              active={active}
              fullAddress={fullPayerAddress}
            />
          )}
        </View>

        <Text style={styles.sectionLabel}>{t('send.step.recipient')}</Text>
        {recipientCard ? (
          <View style={styles.payerField}>{recipientCard}</View>
        ) : (
          <View style={styles.fieldBox}>
            <TextInput
              accessibilityLabel={t('send.step.recipient')}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!building && active}
              onChangeText={onChangeDestination}
              onBlur={onBlurRecipient}
              placeholder={t('send.form.destinationPlaceholder')}
              placeholderTextColor={theme.colors.textSecondary}
              style={styles.fieldInput}
              value={destination}
            />
            {onChooseRecipient ? (
              <NativeIconButton
                label={t('send.recipient.chooseFrom')}
                icon={<AppIcon name="contact" color={theme.colors.textSecondary} />}
                disabled={building || !active}
                onPress={() => {
                  if (active && !building) onChooseRecipient();
                }}
              />
            ) : null}
            {onScanRecipient ? (
              <NativeIconButton
                label={t('contacts.scan.open')}
                icon={<AppIcon name="scan" color={theme.colors.textSecondary} />}
                disabled={building || !active}
                onPress={() => {
                  if (active && !building) onScanRecipient();
                }}
              />
            ) : null}
          </View>
        )}
        {destinationError ? (
          <Text accessibilityRole="alert" style={styles.recipientError}>
            {destinationError}
          </Text>
        ) : null}
        <Text style={styles.sectionLabel}>{t('send.form.amount')}</Text>
        <View style={styles.amountBox}>
          <View style={styles.amountEntry}>
            <TextInput
              accessibilityLabel={t('send.form.amount')}
              editable={!building && active}
              keyboardType="decimal-pad"
              onChangeText={onChangeAmount}
              placeholder="0"
              placeholderTextColor={theme.colors.textSecondary}
              style={styles.amountInput}
              value={amount}
            />
            <View style={styles.assetPicker}>
              <AssetPicker
                balances={balances}
                selectedAsset={selectedAsset}
                disabled={building || !active || balancePending}
                onSelect={onSelectAsset}
                label={t('send.form.asset')}
                purpose="send"
                nativeSendAvailable={nativeAvailable}
                compactTrigger
                appearance="interface-flow"
              />
            </View>
          </View>
          <View style={styles.amountAvailability}>
            <Text accessibilityLiveRegion={balancePending ? 'polite' : 'none'} style={styles.availableLabel}>
              {balanceStatus ?? t('assets.availability.available')}
            </Text>
            {balancePending ? null : (
              <Text accessibilityLiveRegion="polite" style={styles.availableValue}>
                {spendable === undefined
                  ? t('assets.availability.unknown')
                  : `${stripAmountPadding(spendable)} ${selectedAsset.code}`}
              </Text>
            )}
            {entryBalance === 'failed' && onRefreshBalance ? (
              <NativeButton
                label={t('send.step.retryBalance')}
                variant="quiet"
                size="sm"
                disabled={building || !active}
                onPress={onRefreshBalance}
              />
            ) : null}
            {onMax ? (
              <NativeButton
                label={t('swap.form.max')}
                variant="quiet-inline"
                size="sm"
                disabled={maxDisabled}
                onPress={onMax}
              />
            ) : null}
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('send.form.memo')}
          accessibilityState={{ expanded: memoExpanded, disabled: building || !active }}
          disabled={building || !active}
          onPress={onToggleMemo}
          style={[styles.fieldBox, styles.memoRow]}
        >
          <Text style={styles.memoLabel}>{t('send.form.memo')}</Text>
          {memoCollapsed && memoValue ? <Text numberOfLines={1} style={styles.memoPreview}>{memoValue}</Text> : null}
          <AppIcon name={memoExpanded ? 'chevronUp' : 'chevronDown'} size={18} color={theme.colors.textSecondary} />
        </Pressable>
        {memoExpanded ? (
          <View style={styles.memoPicker}>
            <SelectField
              appearance="setting"
              label={t('send.memo.typeLabel')}
              iconStyle="lucide"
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
        ) : null}
        {memoExpanded ? (
          <View style={styles.fieldBox}>
            <TextInput
              accessibilityLabel={t(`send.memo.input.${memoType}`)}
              autoCapitalize={memoType === 'hash' || memoType === 'return' ? 'characters' : 'none'}
              autoCorrect={false}
              editable={!building && active}
              keyboardType={memoType === 'id' ? 'number-pad' : 'default'}
              onChangeText={onChangeMemoValue}
              placeholder={t(`send.memo.placeholder.${memoType}`)}
              placeholderTextColor={theme.colors.textSecondary}
              style={styles.fieldInput}
              value={memoValue}
            />
          </View>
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
        {blockedReason ? <Text style={styles.fieldHint}>{blockedReason}</Text> : null}
        {balanceRefresh === 'failed' || amountMessage || error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {balanceRefresh === 'failed' ? t('send.blocked.loadErrorTitle') : (amountMessage ?? error)}
          </Text>
        ) : null}
        {!balancePending && onRefreshBalance && canRecheckBalance ? (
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
          accessibilityHint={destinationError ?? balanceStatus ?? blockedReason ?? amountMessage}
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
          <Text style={styles.reviewButtonText}>{building ? t('send.step.preparing') : t('send.step.toSummary')}</Text>
        </Pressable>
      </View>
    </>
  );
}
