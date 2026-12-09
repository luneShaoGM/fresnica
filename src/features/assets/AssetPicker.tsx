import React, { useEffect, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { AppIcon } from '@ui/components/AppIcon';
import { formatDisplayAmount, stripAmountPadding } from '@ui/formatDisplayAmount';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { BottomSheet } from '../../ui/components';
import { NativeButton } from '../../ui/components/NativeButton';
import { useAppTheme, useThemedStyles } from '../../ui/theme';
import { useLocalization } from '../../locale';
import type { BalanceAsset, BalanceLine } from '../../capabilities/balance/types';
import { TokenAssetIcon } from './TokenAssetIcon';
import { useTokenIconContext } from './tokenIconContext';
import { assetIssuerSublabel, assetSelectionKey, matchesAssetSearch, nativeAssetFirst, sendAssetAvailability } from './assetSelection';
import { createAssetPickerStyles } from './assetPickerStyles';

export function AssetPicker({
  balances,
  selectedAsset,
  disabled = false,
  onSelect,
  label,
  purpose,
  nativeSendAvailable,
  compactTrigger = false,
  appearance,
}: Readonly<{
  balances: readonly BalanceLine[];
  selectedAsset: BalanceAsset | undefined;
  disabled?: boolean;
  onSelect: (asset: BalanceAsset) => void;
  label: string;
  purpose?: 'send' | 'swap' | 'order';
  nativeSendAvailable?: string;
  compactTrigger?: boolean;
  appearance?: 'interface-flow';
}>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const styles = useThemedStyles(createAssetPickerStyles);
  const theme = useAppTheme();
  const { t } = useLocalization();
  const { service: tokenIcons, snapshot: iconSettings } = useTokenIconContext();
  const flow = appearance === 'interface-flow';
  const compactSwap = flow && purpose === 'swap';
  const close = () => {
    if (flow) Keyboard.dismiss();
    setOpen(false);
    setQuery('');
  };
  useEffect(() => {
    if (disabled) {
      setOpen(false);
      setQuery('');
    }
  }, [disabled]);
  const selectedKey = selectedAsset && assetSelectionKey(selectedAsset);
  const selected = balances.find(line => assetSelectionKey(line.asset) === selectedKey);
  const displayAvailability = (asset: BalanceAsset, line?: BalanceLine) =>
    purpose !== 'send'
      ? undefined
      : asset.kind === 'credit'
        ? sendAssetAvailability(line)
        : nativeSendAvailable === undefined
          ? undefined
          : { available: nativeSendAvailable, blockedReason: undefined };
  const selectedAvailability = selectedAsset && displayAvailability(selectedAsset, selected);
  const selectedLabel = selectedAsset ? [
    `${label}: ${selectedAsset.code}`,
    selectedAsset.kind === 'credit' ? selectedAsset.issuer : t('assets.picker.native'),
    !flow ? `${t('assets.picker.balance')}: ${selected ? stripAmountPadding(selected.balance) : '—'}` : undefined,
    !compactTrigger && selectedAvailability
      ? `${t('assets.availability.available')}: ${stripAmountPadding(selectedAvailability.available ?? t('assets.availability.unknown'))}`
      : undefined,
  ]
    .filter(Boolean)
    .join(', ') : label;
  const hasChoices = balances.length >= (selectedAsset ? 2 : 1);
  const canOpen = !disabled && hasChoices;
  const content = (asset: BalanceAsset, balance: string, line?: BalanceLine, compact = false) => {
    const availability = displayAvailability(asset, line);
    return (
      <>
        <TokenAssetIcon asset={asset} />
        <View style={styles.body}>
          <Text style={styles.code}>{asset.code}</Text>
          <Text style={styles.detail}>{asset.kind === 'credit' ? asset.issuer : t('assets.picker.native')}</Text>
          {compact ? null : (
            <Text style={styles.detail}>
              {t('assets.picker.balance')}: {stripAmountPadding(balance)}
            </Text>
          )}
          {!compact && availability ? (
            <Text style={styles.detail}>
              {t('assets.availability.available')}: {stripAmountPadding(availability.available ?? t('assets.availability.unknown'))}
            </Text>
          ) : null}
          {!compact && availability?.blockedReason ? (
            <Text style={styles.detail}>{t(`assets.availability.send.${availability.blockedReason}`)}</Text>
          ) : null}
        </View>
      </>
    );
  };
  // Keep exact issuer identity in the search, accessibility and selection data.
  const issuerDisplays = new Map<string, Set<string>>();
  const tokenCodes = new Map<string, number>();
  if (flow) {
    for (const { asset } of balances) {
      const code = asset.code.toUpperCase();
      tokenCodes.set(code, (tokenCodes.get(code) ?? 0) + 1);
      if (asset.kind !== 'credit') continue;
      const key = formatPublicAddress(asset.issuer);
      const issuers = issuerDisplays.get(key) ?? new Set<string>();
      issuers.add(asset.issuer);
      issuerDisplays.set(key, issuers);
    }
  }
  const hasIssuerCollision = (shortened: string) => (issuerDisplays.get(shortened)?.size ?? 0) > 1;
  const flowIssuer = (asset: BalanceAsset) => {
    if (asset.kind !== 'credit') return 'stellar.org';
    const compact = formatPublicAddress(asset.issuer);
    return hasIssuerCollision(compact) ? asset.issuer : compact;
  };
  const cachedDomain = (asset: BalanceAsset) =>
    (compactSwap || purpose === 'order') && asset.kind === 'credit' && iconSettings.enabled ? tokenIcons?.readDomain(asset) : undefined;
  const flowSubtitle = (asset: BalanceAsset) => {
    if ((!compactSwap && purpose !== 'order') || asset.kind === 'native') return flowIssuer(asset);
    const overlappingCode = (tokenCodes.get(asset.code.toUpperCase()) ?? 0) > 1;
    const issuer = flowIssuer(asset);
    const domain = cachedDomain(asset);
    // A domain is a display hint, not a substitute for the exact issuer.
    return overlappingCode ? (domain ? `${domain} · ${issuer}` : issuer) : assetIssuerSublabel(asset.issuer, domain);
  };
  const pickerSearch = (
    <TextInput
      accessibilityLabel={t('assets.picker.search')}
      placeholder={t('assets.picker.search')}
      placeholderTextColor={flow ? theme.colors.textSecondary : theme.colors.textTertiary}
      autoCapitalize="none"
      autoCorrect={false}
      value={query}
      onChangeText={setQuery}
      style={flow ? styles.flowSearch : styles.search}
    />
  );
  const ordered = purpose === 'send' || purpose === 'order'
    ? nativeAssetFirst(balances, line => line.asset)
    : balances;
  const rows = ordered.filter(
    line =>
      matchesAssetSearch(line.asset, query) ||
      cachedDomain(line.asset)?.toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (flow) {
    const wrapSelectedIssuer = purpose === 'send' && selectedAsset?.kind === 'credit'
      && hasIssuerCollision(formatPublicAddress(selectedAsset.issuer));
    const textAvailable = (asset: BalanceAsset, line?: BalanceLine) => {
      if (purpose !== 'send') return undefined;
      const available = displayAvailability(asset, line)?.available;
      return `${t('assets.availability.available')}: ${
        available === undefined ? t('assets.availability.unknown') : formatDisplayAmount(available)
      }`;
    };
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={selectedLabel}
          accessibilityState={{ disabled: !canOpen, expanded: open && canOpen }}
          disabled={!canOpen}
          onPress={() => setOpen(true)}
          hitSlop={compactSwap ? { top: 2, bottom: 2 } : undefined}
          style={({ pressed }) => [
            ...(compactSwap ? [styles.flowCompactTrigger] : [styles.row, styles.flowTrigger]),
            pressed && styles.flowPressed,
          ]}
        >
          {selectedAsset ? <TokenAssetIcon asset={selectedAsset} size={compactSwap ? 26 : undefined} /> : null}
          {!selectedAsset ? (
            <View style={styles.flowRowBody}><Text style={styles.code}>{label}</Text></View>
          ) : compactSwap ? (
            <Text numberOfLines={1} style={[styles.code, styles.flowCompactCode]}>{selectedAsset.code}</Text>
          ) : (
            <View style={styles.flowRowBody}>
              <Text style={styles.code}>{selectedAsset.code}</Text>
              <Text numberOfLines={wrapSelectedIssuer ? undefined : 1} style={styles.detail}>{flowSubtitle(selectedAsset)}</Text>
            </View>
          )}
          {hasChoices ? <AppIcon name="chevronDown" size={compactSwap ? 14 : 18} /> : null}
        </Pressable>
        <BottomSheet
          variant="picker"
          visible={open && canOpen}
          onClose={close}
          closeLabel={t('common.close')}
          avoidAndroidKeyboard
          pickerChrome={{ title: label, cancelLabel: t('common.cancel') }}
        >
          <View style={styles.flowSearchShell}>
            <AppIcon name="search" size={18} />
            {pickerSearch}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('assets.picker.clear')}
              onPress={() => setQuery('')}
              style={({ pressed }) => [styles.flowIconButton, pressed && styles.flowPressed]}
            >
              <AppIcon name="close" size={18} />
            </Pressable>
          </View>
          <FlatList
            style={styles.flowList}
            data={rows}
            keyExtractor={line => assetSelectionKey(line.asset)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.flowListContent}
            ListEmptyComponent={<Text style={styles.detail}>{t('assets.picker.empty')}</Text>}
            renderItem={({ item }) => {
              const isSelected = assetSelectionKey(item.asset) === selectedKey;
              const blockedReason = purpose === 'send' ? sendAssetAvailability(item).blockedReason : undefined;
              const unavailable = !canOpen || blockedReason !== undefined;
              const available = textAvailable(item.asset, item);
              const domain = cachedDomain(item.asset);
              const issuer = item.asset.kind === 'credit' ? item.asset.issuer : flowIssuer(item.asset);
              const subtitle = flowSubtitle(item.asset);
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected, disabled: unavailable }}
                  accessibilityLabel={[item.asset.code, domain, issuer, available].filter(Boolean).join(', ')}
                  accessibilityHint={blockedReason ? t(`assets.availability.send.${blockedReason}`) : undefined}
                  disabled={unavailable}
                  onPress={() => {
                    if (unavailable) return;
                    onSelect(item.asset);
                    close();
                  }}
                  style={({ pressed }) => [
                    styles.flowRow,
                    unavailable && styles.flowUnavailable,
                    pressed && styles.flowPressed,
                  ]}
                >
                  <View style={styles.flowRowBody}>
                    <Text style={styles.code}>{item.asset.code}</Text>
                    {subtitle ? (
                      <Text
                        numberOfLines={(compactSwap || purpose === 'order') && (tokenCodes.get(item.asset.code.toUpperCase()) ?? 0) <= 1 ? 1 : undefined}
                        ellipsizeMode={domain ? 'middle' : 'tail'}
                        style={styles.detail}
                      >
                        {subtitle}
                      </Text>
                    ) : null}
                    {available ? <Text style={styles.detail}>{available}</Text> : null}
                    {blockedReason ? (
                      <Text style={styles.detail}>{t(`assets.availability.send.${blockedReason}`)}</Text>
                    ) : null}
                  </View>
                  {isSelected ? <AppIcon name="check" size={20} /> : null}
                </Pressable>
              );
            }}
          />
        </BottomSheet>
      </>
    );
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={selectedLabel}
        accessibilityState={{ disabled: !canOpen, expanded: open && canOpen }}
        disabled={!canOpen}
        onPress={() => setOpen(true)}
        style={[styles.row, compactTrigger ? styles.compactRow : undefined]}
      >
        {selectedAsset ? content(selectedAsset, selected ? stripAmountPadding(selected.balance) : '—', selected, compactTrigger) : <Text style={styles.code}>{label}</Text>}
        {hasChoices ? <Text style={styles.indicator}>⌄</Text> : null}
      </Pressable>
      <BottomSheet visible={open && canOpen} onClose={close} closeLabel={t('common.cancel')}>
        <KeyboardAvoidingView style={styles.sheet} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.header}>
            <Text style={styles.title}>{label}</Text>
            <NativeButton label={t('common.cancel')} variant="secondary" size="sm" onPress={close} />
          </View>
          {pickerSearch}
          {query ? (
            <NativeButton label={t('assets.picker.clear')} variant="quiet" size="sm" onPress={() => setQuery('')} />
          ) : null}
          <FlatList
            data={rows}
            keyExtractor={line => assetSelectionKey(line.asset)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.list}
            ListEmptyComponent={<Text style={styles.detail}>{t('assets.picker.empty')}</Text>}
            renderItem={({ item }) => {
              const isSelected = assetSelectionKey(item.asset) === selectedKey;
              const blockedReason = purpose === 'send' ? sendAssetAvailability(item).blockedReason : undefined;
              const unavailable = disabled || blockedReason !== undefined;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected, disabled: unavailable }}
                  accessibilityHint={blockedReason ? t(`assets.availability.send.${blockedReason}`) : undefined}
                  disabled={unavailable}
                  onPress={() => {
                    if (unavailable) return;
                    onSelect(item.asset);
                    close();
                  }}
                  style={[styles.row, isSelected ? styles.selected : undefined]}
                >
                  {content(item.asset, item.balance, item)}
                  <Text style={styles.indicator}>{isSelected ? '◉' : '○'}</Text>
                </Pressable>
              );
            }}
          />
        </KeyboardAvoidingView>
      </BottomSheet>
    </>
  );
}
