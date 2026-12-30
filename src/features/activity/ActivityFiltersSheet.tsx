import { AppSwitch } from '@ui/components/AppSwitch';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { BottomSheet, SelectField } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { SelectableChip } from '@ui/components/SelectableChip';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { incompleteActivityQuantityAmount, type ActivityQuantityFilter } from './activityQuantityFilter';
import type { ActivityFilter } from './activityList';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { createStyles } from './styles';

export type ActivityDisplayFilters = Readonly<{
  type: ActivityFilter;
  showHidden: boolean;
  hideDust: boolean;
  showFailed: boolean;
  hiddenAssets: ReadonlySet<string>;
  quantity: ActivityQuantityFilter;
}>;
const TYPES: readonly ActivityFilter[] = [
  'all',
  'payments',
  'trustlines',
  'swaps',
  'offers',
  'pools',
  'accounts',
  'other',
  'failed',
];

export function ActivityFiltersSheet({
  initial,
  assets,
  onClose,
  onApply,
}: Readonly<{
  initial: ActivityDisplayFilters;
  assets: readonly string[];
  onClose: () => void;
  onApply: (filters: ActivityDisplayFilters) => void;
}>) {
  const { t } = useLocalization();
  const { service: tokenIcons, snapshot: tokenSettings } = useTokenIconContext();
  const styles = useThemedStyles(createStyles);
  const [draft, setDraft] = useState(initial);
  const [assetControlsExpanded, setAssetControlsExpanded] = useState(false);
  const identities = [...new Set([...assets, ...(draft.quantity.asset ? [draft.quantity.asset] : [])])];
  const issued = new Map(identities.filter(identity => identity !== 'native:XLM').map(identity => {
    const [code, issuer] = JSON.parse(identity) as [string, string];
    return [identity, { kind: 'credit', code, issuer } as const] as const;
  }));
  const subtitle = cachedAssetSubtitles([...issued.values()], asset => tokenSettings.enabled ? tokenIcons?.readDomain(asset) : undefined);
  const assetChoices = identities.map(identity => {
    const asset = issued.get(identity);
    if (!asset) return { value: identity, label: 'XLM' };
    const details = subtitle(asset);
    return {
      value: identity, label: asset.code, description: details.text, descriptionNumberOfLines: details.numberOfLines,
      searchText: asset.issuer, accessibilityLabel: `${asset.code}, ${asset.issuer}`,
    };
  });
  return (
    <BottomSheet animateUserClose avoidAndroidKeyboard visible title={t('activity.filters.title')} onClose={onClose} closeLabel={t('common.close')}>
      <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
        <SelectField
          label={t('activity.filters.type')}
          value={draft.type}
          options={TYPES.map(type => ({ value: type, label: t(`activity.filter.${type}`) }))}
          onValueChange={type => setDraft(value => ({ ...value, type }))}
        />
        <Text style={styles.sheetSection}>{t('activity.filters.direction')}</Text>
        <View style={styles.filterOptions}>
          {(['incoming', 'outgoing'] as const).map(direction => (
            <SelectableChip
              key={direction}
              label={t(`activity.filters.${direction}`)}
              appearance="filter"
              accessibilityRole="radio"
              selected={draft.quantity.direction === direction}
              onPress={() =>
                setDraft(value => ({
                  ...value,
                  quantity: {
                    ...value.quantity,
                    direction: value.quantity.direction === direction ? undefined : direction,
                  },
                }))
              }
            />
          ))}
        </View>
        <SelectField
          label={t('activity.filters.asset')}
          value={draft.quantity.asset ?? ''}
          options={[{ value: '', label: t('activity.filters.allAssets') }, ...assetChoices]}
          search={{ label: t('assets.picker.search'), emptyLabel: t('assets.picker.empty') }}
          onValueChange={asset =>
            setDraft(value => ({ ...value, quantity: { ...value.quantity, asset: asset || undefined } }))
          }
        />
        <Text style={styles.settingHint}>{t('activity.filters.loadedAssets')}</Text>
        <Text style={styles.sheetSection}>{t('activity.filters.amount')}</Text>
        <View style={styles.filterOptions}>
          {(['at-most', 'at-least'] as const).map(comparison => (
            <SelectableChip
              key={comparison}
              label={t(`activity.filters.${comparison}`)}
              appearance="filter"
              accessibilityRole="radio"
              selected={draft.quantity.comparison === comparison}
              onPress={() =>
                setDraft(value => ({
                  ...value,
                  quantity: {
                    ...value.quantity,
                    comparison: value.quantity.comparison === comparison ? undefined : comparison,
                  },
                }))
              }
            />
          ))}
        </View>
        <SelectField
          label={t('activity.filters.amountValue')}
          value={draft.quantity.amount ?? ''}
          options={[
            { value: '', label: t('activity.filters.anyAmount') },
            ...['10', '25', '50', '100', '250', '500', '1000'].map(amount => ({ value: amount, label: amount })),
          ]}
          onValueChange={amount =>
            setDraft(value => ({ ...value, quantity: { ...value.quantity, amount: amount || undefined } }))
          }
        />
        <Text style={styles.settingHint}>{t('activity.filters.amountHint')}</Text>
        <View style={styles.settingRow}>
          <View style={styles.settingCopy}>
            <Text style={styles.settingTitle}>{t('activity.filters.hideDust')}</Text>
            <Text style={styles.settingHint}>{t('activity.filters.dustHint')}</Text>
          </View>
          <AppSwitch
            accessibilityLabel={t('activity.filters.hideDust')}
            accessibilityHint={t('activity.filters.dustHint')}
            value={draft.hideDust}
            onValueChange={value => setDraft(current => ({ ...current, hideDust: value }))}
          />
        </View>
        <View style={styles.settingRow}>
          <View style={styles.settingCopy}>
            <Text style={styles.settingTitle}>{t('activity.visibility.showMarked')}</Text>
            <Text style={styles.settingHint}>{t('activity.filters.hiddenHint')}</Text>
          </View>
          <AppSwitch
            accessibilityLabel={t('activity.visibility.showMarked')}
            accessibilityHint={t('activity.filters.hiddenHint')}
            value={draft.showHidden}
            onValueChange={value => setDraft(current => ({ ...current, showHidden: value }))}
          />
        </View>
        <View style={styles.settingRow}>
          <Text style={[styles.settingTitle, styles.settingCopy]}>{t('activity.filters.showFailed')}</Text>
          <AppSwitch
            accessibilityLabel={t('activity.filters.showFailed')}
            value={draft.showFailed}
            onValueChange={value => setDraft(current => ({ ...current, showFailed: value }))}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('activity.visibility.manageAssets')}
          accessibilityState={{ expanded: assetControlsExpanded }}
          onPress={() => setAssetControlsExpanded(value => !value)}
          style={styles.settingRow}
        >
          <View style={styles.settingCopy}>
            <Text style={styles.settingTitle}>{t('activity.visibility.manageAssets')}</Text>
            <Text style={styles.settingHint}>
              {t('activity.filters.hiddenCount', { count: String(draft.hiddenAssets.size) })}
            </Text>
          </View>
          <AppIcon
            name={assetControlsExpanded ? 'chevronUp' : 'chevronDown'}
            size={16}
            color={styles.sheetIndicator.color}
          />
        </Pressable>
        {assetControlsExpanded ? (
          <View style={styles.assetVisibilityPanel}>
            <Text style={styles.settingHint}>{t('activity.visibility.manualOnly')}</Text>
            {assets.filter(identity => identity !== 'native:XLM').length === 0 ? (
              <Text style={styles.settingHint}>{t('activity.filters.noAssets')}</Text>
            ) : null}
            {assets
              .filter(identity => identity !== 'native:XLM')
              .map(identity => {
                const asset = issued.get(identity);
                if (!asset) return null;
                const { code, issuer } = asset;
                const details = subtitle(asset);
                const hidden = draft.hiddenAssets.has(identity);
                return (
                  <Pressable
                    key={identity}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: hidden }}
                    accessibilityLabel={t(
                      hidden ? 'activity.visibility.restoreAsset' : 'activity.visibility.hideAsset',
                      {
                        asset: `${code} · ${issuer}`,
                      },
                    )}
                    onPress={() =>
                      setDraft(current => {
                        const hiddenAssets = new Set(current.hiddenAssets);
                        if (hiddenAssets.has(identity)) hiddenAssets.delete(identity);
                        else hiddenAssets.add(identity);
                        return { ...current, hiddenAssets };
                      })
                    }
                    style={styles.settingRow}
                  >
                    <View style={styles.settingCopy}>
                      <Text style={styles.settingTitle}>{code}</Text>
                      <Text numberOfLines={details.numberOfLines} style={styles.issuer}>{details.text}</Text>
                    </View>
                    <View style={[styles.sheetCheckbox, hidden && styles.sheetCheckboxSelected]}>
                      {hidden ? <AppIcon name="check" size={14} color={styles.sheetIndicator.color} /> : null}
                    </View>
                  </Pressable>
                );
              })}
          </View>
        ) : null}
      </ScrollView>
      <View style={styles.sheetFooter}>
        <NativeButton label={t('activity.filters.apply')} disabled={incompleteActivityQuantityAmount(draft.quantity)} onPress={() => { if (!incompleteActivityQuantityAmount(draft.quantity)) onApply(draft); }} />
      </View>
    </BottomSheet>
  );
}
