import React from 'react';
import { Pressable, ScrollView, Text } from 'react-native';

import { AppIcon } from '@ui/components/AppIcon';
import { BottomSheet } from '@ui/components/BottomSheet';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import { createStyles } from '../styles';

export type HomeAssetCategory = 'tokens' | 'claimable' | 'pools' | 'contracts';

type Props = Readonly<{
  visible: boolean;
  current: HomeAssetCategory;
  showClaimable: boolean;
  showPools?: boolean;
  showContracts?: boolean;
  onClose: () => void;
  onSelect: (category: HomeAssetCategory) => void;
  onOrders?: () => void;
}>;

const labels: Record<HomeAssetCategory, string> = {
  tokens: 'claimable.category.assets',
  claimable: 'claimable.category.claimable',
  pools: 'market.pools',
  contracts: 'assets.contract.category',
};

export function AssetCategoryDialog({
  visible,
  current,
  showClaimable,
  showPools,
  showContracts,
  onClose,
  onSelect,
  onOrders,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const categories: HomeAssetCategory[] = [
    'tokens',
    ...(showClaimable ? ['claimable' as const] : []),
    ...(showPools ? ['pools' as const] : []),
    ...(showContracts ? ['contracts' as const] : []),
  ];
  return (
    <BottomSheet animateUserClose
      visible={visible}
      onClose={onClose}
      closeLabel={t('common.close')}
      variant="content"
      title={t('claimable.category.choose')}
    >
      <ScrollView contentContainerStyle={styles.categoryList} style={styles.categoryScroll}>
        {categories.map(category => (
          <Pressable
            key={category}
            accessibilityRole="radio"
            accessibilityLabel={t(labels[category])}
            accessibilityState={{ selected: current === category }}
            onPress={() => onSelect(category)}
            style={({ pressed }) => [styles.categoryOption, pressed && styles.pressed]}
          >
            <Text style={styles.categoryOptionText}>{t(labels[category])}</Text>
            {current === category ? <AppIcon name="check" size={18} /> : null}
          </Pressable>
        ))}
        {onOrders ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('market.orders')}
            onPress={onOrders}
            style={({ pressed }) => [styles.categoryOption, pressed && styles.pressed]}
          >
            <Text style={styles.categoryOptionText}>{t('market.orders')}</Text>
            <AppIcon name="chevronRight" size={18} />
          </Pressable>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}
