import { stripAmountPadding } from '@ui/formatDisplayAmount';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { BottomAction, BottomSheet, Button, Screen } from '../../ui/components';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { SelectField } from '@ui/components/SelectField';
import { useAppTheme, useThemedStyles } from '../../ui/theme';
import { useLocalization } from '../../locale';
import type { StellarPaymentAsset, StellarPaymentMemo } from '../../capabilities/stellar/types';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { AccountAvatar } from '../contacts/AccountAvatar';
import { requestAssetKey } from './requestProductFlow';
import { createRequestStyles } from './styles';

type Props = Readonly<{
  embedded?: boolean;
  accountLabel: string;
  accountAddress: string;
  active?: boolean;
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
  linkPreviewOpen: boolean;
  onOpenLinkPreview: () => void;
  onCloseLinkPreview: () => void;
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
  const { service: tokenIcons, snapshot: tokenSettings } = useTokenIconContext();
  const theme = useAppTheme();
  const styles = useThemedStyles(createRequestStyles);
  const actionsEnabled = props.canonicalUri !== undefined && !props.busy;
  const showLink = props.linkPreviewOpen && !!props.canonicalUri;
  const fiat = props.fiatEditor;
  const token = props.selectedAsset.kind === 'native' ? { kind: 'native' as const, code: 'XLM' } : props.selectedAsset;
  const subtitle = cachedAssetSubtitles(props.assets, asset => tokenSettings.enabled ? tokenIcons?.readDomain(asset) : undefined);

  const linkContent = props.canonicalUri ? (
    <>
      {props.canonicalUri.length <= MAX_REQUEST_QR_BYTES ? (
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
      )}
      {props.error ? <Text accessibilityRole="alert" style={styles.error}>{props.error}</Text> : null}
      {props.status ? <Text accessibilityLiveRegion="polite" style={styles.status}>{props.status}</Text> : null}
      <View style={styles.actions}>
        <RequestAction label={t('request.copy')} disabled={!actionsEnabled} onPress={props.onCopy} styles={styles} />
        <RequestAction label={t('request.share')} disabled={!actionsEnabled} onPress={props.onShare} secondary styles={styles} />
      </View>
    </>
  ) : null;
  const form = (
    <ScrollView
      contentContainerStyle={styles.content}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.accountCard}>
        <AccountIdentity
          address={props.accountAddress}
          addressAccessibilityLabel={t('request.addressAccessibility', { address: props.accountAddress })}
          avatar={<AccountAvatar address={props.accountAddress} active={props.active} size={38} />}
          label={t('request.receivingAccount')}
          name={props.accountLabel}
        />
      </View>

      <SelectField
        label={t('request.asset')}
        leading={<TokenAssetIcon asset={token} size={34} />}
        appearance="asset"
        value={requestAssetKey(props.selectedAsset)}
        options={props.assets.map(asset => {
          const value = requestAssetKey(asset);
          if (asset.kind === 'native') return {
            value, label: 'XLM', description: t('assets.picker.native'),
            accessibilityLabel: t('request.assetChoice', { asset: 'XLM' }),
          };
          const identity = subtitle(asset);
          return {
            value, label: asset.code, description: identity.text,
            descriptionNumberOfLines: identity.numberOfLines,
            searchText: asset.issuer,
            accessibilityLabel: t('request.assetChoiceIssued', { code: asset.code, issuer: asset.issuer }),
          };
        })}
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
      <SegmentedControl
        options={[
          { value: 'open', label: t('request.amount.open') },
          { value: 'fixed', label: t('request.amount.fixed') },
        ]}
        value={props.amountEnabled ? 'fixed' : 'open'}
        onValueChange={value => props.onSetAmountEnabled(value === 'fixed')}
        disabled={props.busy}
      />
      {props.amountEnabled ? (
        <>
          <View style={styles.amountBox}>
            <View style={styles.amountEntry}>
              <TextInput
                accessibilityLabel={fiat ? t('request.fiat.input', { currency: fiat.currency }) : t('request.amount.input')}
                editable={!props.busy}
                keyboardType="decimal-pad"
                onChangeText={fiat?.onChange ?? props.onChangeAmount}
                placeholder={t('request.amount.placeholder')}
                placeholderTextColor={theme.colors.textTertiary}
                style={styles.amountInput}
                value={fiat?.value ?? props.amount}
              />
              <Text style={styles.amountUnit}>{fiat?.currency ?? token.code}</Text>
            </View>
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

      {props.embedded && linkContent ? (
        <View style={styles.linkContent}>
          <Text style={styles.sectionLabel}>{t('request.uri')}</Text>
          {linkContent}
        </View>
      ) : null}
      {props.error && !showLink && !(props.embedded && linkContent) ? (
        <Text accessibilityLiveRegion="assertive" style={styles.error}>
          {props.error}
        </Text>
      ) : null}
    </ScrollView>
  );
  if (props.embedded) return (
    <>
      {form}
      <BottomAction>
        <Button label={t('request.back')} onPress={props.onCancel} disabled={props.busy} />
      </BottomAction>
    </>
  );

  const content = (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={t('request.title')} backLabel={t('request.back')} onBack={props.onCancel} />

      {form}
      <BottomAction>
        <Button label={t('receive.createRequestLink')} onPress={props.onOpenLinkPreview} disabled={!actionsEnabled} />
      </BottomAction>
      {showLink && props.canonicalUri ? (
        <BottomSheet
          visible
          variant="picker"
          closeLabel={t('common.close')}
          title={t('request.uri')}
          pickerFooterLabel={t('common.close')}
          onClose={props.onCloseLinkPreview}
        >
          <ScrollView contentContainerStyle={styles.linkContent} keyboardShouldPersistTaps="handled">
            {linkContent}
          </ScrollView>
        </BottomSheet>
      ) : null}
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
