import React, { useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, Text, View } from 'react-native';

import type { Asset, Offer } from '@capabilities/markets/types';
import { assetKey } from '@capabilities/stellar/classicAmounts';
import { AppIcon } from '@ui/components/AppIcon';
import { BottomSheet } from '@ui/components/BottomSheet';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { SelectableChip } from '@ui/components/SelectableChip';
import { useThemedStyles } from '@ui/theme';

import { useLocalization } from '../../locale';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { openOrderAssets, orderAssetCode } from './orderListQuery';
import { createStyles } from './styles';

export function OrderAssetFilter({ offers, asset, onSelect }: Readonly<{
  offers: readonly Offer[]; asset?: Asset; onSelect: (asset?: Asset) => void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const { service, snapshot } = useTokenIconContext();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const options = useMemo(() => openOrderAssets(offers, asset), [offers, asset]);
  const subtitle = useMemo(() => cachedAssetSubtitles(options, item =>
    snapshot.enabled ? service?.readDomain(item) : undefined), [options, service, snapshot]);
  const close = () => { Keyboard.dismiss(); setOpen(false); setText(''); };
  const select = (next?: Asset) => { close(); onSelect(next); };
  const key = asset && assetKey(asset);
  const all = t('activity.filters.allAssets');
  const term = text.trim().toLowerCase();
  const identity = (item: Asset) => item.kind === 'native' ? t('assets.picker.native') : subtitle(item).text;
  const choices = open ? options.filter(item => !term || assetKey(item).toLowerCase().includes(term) ||
    identity(item).toLowerCase().includes(term)) : [];
  const selectedLabel = asset ? orderAssetCode(asset) + ' · ' + identity(asset) : all;
  return (
    <View style={styles.orderQueryControls}>
      <SelectableChip appearance="filter" label={selectedLabel} selected={Boolean(asset)}
        accessibilityLabel={t('activity.filters.asset') + ': ' + (key ?? all)}
        onPress={() => { Keyboard.dismiss(); setOpen(true); }} />
      {open ? (
        <BottomSheet animateUserClose variant="picker" visible title={t('activity.filters.asset')} onClose={close}
          closeLabel={t('common.close')} pickerFooterLabel={t('common.cancel')} avoidAndroidKeyboard>
          <FlatList
            style={styles.orderAssetFilterList}
            contentContainerStyle={styles.orderAssetFilterContent}
            data={choices}
            keyExtractor={assetKey}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <>
                <ListSearchField label={t('assets.picker.search')} value={text} onChangeText={setText}
                  style={styles.orderAssetFilterSearch} />
                {!term ? (
                  <Pressable accessibilityRole="radio" accessibilityState={{ selected: !asset }} onPress={() => select()}
                    style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}>
                    <Text style={[styles.listTitle, styles.listCopy]}>{all}</Text>
                    {!asset ? <AppIcon name="check" size={20} /> : null}
                  </Pressable>
                ) : null}
              </>
            }
            ListEmptyComponent={term ? <Text style={styles.label}>{t('assets.picker.empty')}</Text> : undefined}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="radio" accessibilityLabel={assetKey(item)}
                accessibilityState={{ selected: assetKey(item) === key }} onPress={() => select(item)}
                style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}>
                <View style={styles.listCopy}>
                  <Text style={styles.listTitle}>{orderAssetCode(item)}</Text>
                  <Text style={styles.listSubtitle}>{identity(item)}</Text>
                </View>
                {assetKey(item) === key ? <AppIcon name="check" size={20} /> : null}
              </Pressable>
            )} />
        </BottomSheet>
      ) : null}
    </View>
  );
}
