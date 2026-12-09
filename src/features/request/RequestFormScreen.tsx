import { stripAmountPadding } from '@ui/formatDisplayAmount';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Screen } from '../../ui/components';
import { SelectField } from '@ui/components/SelectField';
import { useAppTheme, useThemedStyles } from '../../ui/theme';
import { useLocalization } from '../../locale';
import type { StellarPaymentAsset, StellarPaymentMemo } from '../../capabilities/stellar/types';
import { requestAssetKey } from './requestProductFlow';
import { createRequestStyles } from './styles';

type Props = Readonly<{
  accountLabel: string;
  accountAddress: string;
  assets: readonly StellarPaymentAsset[];
  selectedAsset: StellarPaymentAsset;
  assetWarning?: string;
  amountEnabled: boolean;
  amount: string;
  fiatEntry?: Readonly<{ currency: string; available: boolean; onOpen: () => void }>;
  fiatEditor?: Readonly<{
    currency: string;
    value: string;
    rate?: string;
    previewXlm?: string;
    canUseNewQuote: boolean;
    onChange: (value: string) => void;
    onUseNewQuote: () => void;
    onCancel: () => void;
    onApply: () => void;
  }>;
  memoType: 'none' | StellarPaymentMemo['type'];
  memoValue: string;
  message: string;
  canonicalUri?: string;
  error?: string;
  status?: string;
  busy: boolean;
  onSelectAsset: (asset: StellarPaymentAsset) => void;
  onSetAmountEnabled: (enabled: boolean) => void;
  onChangeAmount: (value: string) => void;
  onSelectMemoType: (type: 'none' | StellarPaymentMemo['type']) => void;
  onChangeMemoValue: (value: string) => void;
  onChangeMessage: (value: string) => void;
  onCopy: () => void;
  onShare: () => void;
  onCancel: () => void;
}>;

// The canonical URI is ASCII. Version 40 at correction level L holds 2,953 bytes in byte mode.
const MAX_REQUEST_QR_BYTES = 2953;

export function RequestFormScreen(props: Props) {
  const { t } = useLocalization();
  const theme = useAppTheme();
  const styles = useThemedStyles(createRequestStyles);
  const actionsEnabled = props.canonicalUri !== undefined && !props.busy;
  const fiat = props.fiatEditor;

  const content = (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={t('request.title')} backLabel={t('request.back')} onBack={props.onCancel} />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.accountLabel}>{t('request.receiveTo', { label: props.accountLabel })}</Text>
        <View style={styles.addressBox}>
          <Text style={styles.addressTitle}>{t('request.address')}</Text>
          <Text
            accessibilityLabel={t('request.addressAccessibility', { address: props.accountAddress })}
            selectable
            style={styles.address}
          >
            {props.accountAddress}
          </Text>
        </View>

        <SelectField
          label={t('request.asset')}
          value={requestAssetKey(props.selectedAsset)}
          options={props.assets.map(asset => ({
            value: requestAssetKey(asset),
            label: asset.kind === 'native' ? 'XLM' : asset.code,
            description: asset.kind === 'native' ? t('assets.picker.native') : asset.issuer,
            accessibilityLabel: asset.kind === 'native'
              ? t('request.assetChoice', { asset: 'XLM' })
              : t('request.assetChoiceIssued', { code: asset.code, issuer: asset.issuer }),
          }))}
          disabled={props.busy || props.assets.length < 2}
          search={{ label: t('assets.picker.search'), emptyLabel: t('assets.picker.empty') }}
          onValueChange={key => {
            if (props.busy) return;
            const asset = props.assets.find(candidate => requestAssetKey(candidate) === key);
            if (asset && key !== requestAssetKey(props.selectedAsset)) props.onSelectAsset(asset);
          }}
        />
        {props.assetWarning ? <Text style={styles.warning}>{props.assetWarning}</Text> : null}

        <Text style={styles.sectionLabel}>{t('request.amount')}</Text>
        <View style={styles.optionRow}>
          {[false, true].map(enabled => {
            const selected = props.amountEnabled === enabled;
            return (
              <Pressable
                accessibilityLabel={enabled ? t('request.amount.fixed') : t('request.amount.open')}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                disabled={props.busy}
                key={String(enabled)}
                onPress={() => props.onSetAmountEnabled(enabled)}
                style={({ pressed }) => [
                  styles.optionButton,
                  selected ? styles.optionButtonSelected : undefined,
                  pressed ? styles.pressed : undefined,
                ]}
              >
                <Text style={[styles.optionText, selected ? styles.optionTextSelected : undefined]}>
                  {enabled ? t('request.amount.fixed') : t('request.amount.open')}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {props.amountEnabled ? (
          <>
            <View style={styles.fieldBox}>
              <TextInput
                accessibilityLabel={fiat ? t('request.fiat.input', { currency: fiat.currency }) : t('request.amount.input')}
                editable={!props.busy}
                keyboardType="decimal-pad"
                onChangeText={fiat?.onChange ?? props.onChangeAmount}
                placeholder={t('request.amount.placeholder')}
                placeholderTextColor={theme.colors.textTertiary}
                style={styles.fieldInput}
                value={fiat?.value ?? props.amount}
              />
            </View>
            {fiat ? (
              <>
                <Text accessibilityLiveRegion="polite" style={styles.fieldHint}>
                  {fiat.rate === undefined
                    ? t('request.fiat.expired')
                    : t('request.fiat.rate', { rate: fiat.rate, currency: fiat.currency })}
                </Text>
                {fiat.previewXlm ? (
                  <Text accessibilityLiveRegion="polite" style={styles.fieldHint}>
                    {t('request.fiat.preview', { amount: stripAmountPadding(fiat.previewXlm) })}
                  </Text>
                ) : fiat.value && fiat.rate ? (
                  <Text style={styles.warning}>{t('request.fiat.invalid')}</Text>
                ) : null}
                <View style={styles.actions}>
                  <RequestAction label={t('request.fiat.cancel')} disabled={props.busy} onPress={fiat.onCancel} secondary styles={styles} />
                  {fiat.rate === undefined ? (
                    <RequestAction label={t('request.fiat.newQuote')} disabled={props.busy || !fiat.canUseNewQuote} onPress={fiat.onUseNewQuote} styles={styles} />
                  ) : (
                    <RequestAction label={t('request.fiat.apply')} disabled={props.busy || fiat.previewXlm === undefined} onPress={fiat.onApply} styles={styles} />
                  )}
                </View>
              </>
            ) : (
              <>
                <Text style={styles.fieldHint}>{t('request.amount.hint')}</Text>
                {props.fiatEntry ? (
                  <>
                    <RequestAction
                      label={t('request.fiat.open', { currency: props.fiatEntry.currency })}
                      disabled={props.busy || !props.fiatEntry.available}
                      onPress={props.fiatEntry.onOpen}
                      secondary
                      styles={styles}
                    />
                    {!props.fiatEntry.available ? <Text style={styles.fieldHint}>{t('request.fiat.unavailable')}</Text> : null}
                  </>
                ) : null}
              </>
            )}
          </>
        ) : null}

        <SelectField
          label={t('request.memo')}
          value={props.memoType}
          options={(['none', 'text', 'id', 'hash', 'return'] as const).map(type => ({
            value: type,
            label: t(`request.memo.type.${type}`),
          }))}
          disabled={props.busy}
          onValueChange={type => {
            if (!props.busy && type !== props.memoType) props.onSelectMemoType(type);
          }}
        />
        {props.memoType !== 'none' ? (
          <View style={styles.fieldBox}>
            <TextInput
              accessibilityLabel={t(`request.memo.input.${props.memoType}`)}
              autoCapitalize={props.memoType === 'hash' || props.memoType === 'return' ? 'characters' : 'none'}
              autoCorrect={false}
              editable={!props.busy}
              keyboardType={props.memoType === 'id' ? 'number-pad' : 'default'}
              onChangeText={props.onChangeMemoValue}
              placeholder={t(`request.memo.placeholder.${props.memoType}`)}
              placeholderTextColor={theme.colors.textTertiary}
              style={styles.fieldInput}
              value={props.memoValue}
            />
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>{t('request.message')}</Text>
        <View style={styles.fieldBox}>
          <TextInput
            accessibilityLabel={t('request.message.input')}
            editable={!props.busy}
            maxLength={300}
            multiline
            onChangeText={props.onChangeMessage}
            placeholder={t('request.message.placeholder')}
            placeholderTextColor={theme.colors.textTertiary}
            style={styles.messageInput}
            value={props.message}
          />
        </View>
        <Text style={styles.fieldHint}>{t('request.message.hint')}</Text>

        {props.error ? (
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            {props.error}
          </Text>
        ) : null}
        {props.status ? (
          <Text accessibilityLiveRegion="polite" style={styles.status}>
            {props.status}
          </Text>
        ) : null}

        <View style={styles.actions}>
          <RequestAction label={t('request.copy')} disabled={!actionsEnabled} onPress={props.onCopy} styles={styles} />
          <RequestAction
            label={t('request.share')}
            disabled={!actionsEnabled}
            onPress={props.onShare}
            styles={styles}
          />
        </View>

        {props.canonicalUri ? (
          props.canonicalUri.length <= MAX_REQUEST_QR_BYTES ? (
            <View
              accessible
              accessibilityLabel={t('request.qr.accessibility', {
                address: props.accountAddress,
                uri: props.canonicalUri,
              })}
              accessibilityRole="image"
              style={styles.qrPanel}
            >
              <QRCode size={210} quietZone={28} ecl="L" value={props.canonicalUri} />
            </View>
          ) : (
            <Text style={styles.fieldHint}>{t('request.qr.tooLong')}</Text>
          )
        ) : null}

      </ScrollView>
    </Screen>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboardAvoiding}>
      {content}
    </KeyboardAvoidingView>
  );
}

export { formatPublicAddress as maskRequestIssuer } from '@ui/formatPublicAddress';

type ActionStyles = ReturnType<typeof createRequestStyles>;

function RequestAction({
  label,
  disabled,
  onPress,
  secondary = false,
  styles,
}: Readonly<{ label: string; disabled: boolean; onPress: () => void; secondary?: boolean; styles: ActionStyles }>) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        secondary ? styles.secondaryActionButton : undefined,
        disabled ? styles.actionDisabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <Text style={[styles.actionText, secondary ? styles.secondaryActionText : undefined]}>{label}</Text>
    </Pressable>
  );
}
