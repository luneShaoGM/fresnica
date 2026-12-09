import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { AppModal } from '@ui/components';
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
    ...(showContracts ? ['contracts' as const] : []),
    ...(showPools ? ['pools' as const] : []),
    ...(showClaimable ? ['claimable' as const] : []),
  ];
  return (
    <AppModal visible={visible} onRequestClose={onClose} scrollable>
      <View style={styles.categoryDialogHeading}>
        <Text style={styles.sectionTitle}>{t('claimable.category.choose')}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={onClose}
          style={styles.categoryDialogClose}
        >
          <Text style={styles.sectionLink}>{t('common.close')}</Text>
        </Pressable>
      </View>
      {categories.map(category => (
        <Pressable
          key={category}
          accessibilityRole="radio"
          accessibilityLabel={t(
            category === 'pools'
              ? 'market.pools'
              : category === 'contracts'
                ? 'assets.contract.category'
                : category === 'tokens'
                  ? 'claimable.category.assets'
                  : 'claimable.category.claimable',
          )}
          accessibilityState={{ selected: current === category }}
          onPress={() => onSelect(category)}
          style={[styles.categoryOption, current === category ? styles.categoryOptionSelected : undefined]}
        >
          <Text style={styles.categoryOptionText}>
            {t(
              category === 'pools'
                ? 'market.pools'
                : category === 'contracts'
                  ? 'assets.contract.category'
                  : category === 'tokens'
                    ? 'claimable.category.assets'
                    : 'claimable.category.claimable',
            )}
          </Text>
        </Pressable>
      ))}
      {onOrders ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('market.orders')}
          onPress={onOrders}
          style={styles.categoryOption}
        >
          <Text style={styles.categoryOptionText}>{t('market.orders')}</Text>
        </Pressable>
      ) : null}
    </AppModal>
  );
}
