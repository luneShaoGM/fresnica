import React from 'react';
import { Pressable, ScrollView, Text } from 'react-native';

import { AppIcon, type AppIconName } from '@ui/components/AppIcon';
import { BottomSheet } from '@ui/components/BottomSheet';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import type { HomeAssetFilters } from '../homeAssetFilters';
import { createStyles } from '../styles';

export function HomeAssetFiltersSheet({
  visible,
  onClose,
  onDismiss,
  filters,
  hideBalances,
  onToggleBalances,
  onChange,
  canAddAsset,
  onAddAsset,
}: Readonly<{
  visible: boolean;
  onClose: () => void;
  onDismiss: () => void;
  filters?: HomeAssetFilters;
  hideBalances: boolean;
  onToggleBalances?: () => void;
  onChange: (change: Partial<HomeAssetFilters>) => void;
  canAddAsset: boolean;
  onAddAsset: () => void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  return (
    <BottomSheet animateUserClose variant="content" visible={visible} onClose={onClose} onDismiss={onDismiss} title={t('home.assetOptions.title')}>
      <ScrollView style={styles.categoryScroll} contentContainerStyle={styles.assetFilterContent}>
        {onToggleBalances ? (
          <AssetMenuButton
            icon={hideBalances ? 'eyeOff' : 'eye'}
            label={t('home.privacy.hideBalances')}
            checked={hideBalances}
            disabled={!visible}
            onPress={onToggleBalances}
          />
        ) : null}
        {filters ? (
          <>
            <AssetMenuButton
              icon={filters.starredOnly ? 'starFilled' : 'star'}
              label={t('home.assetFilters.starredOnly')}
              checked={filters.starredOnly}
              onPress={() => onChange({ starredOnly: !filters.starredOnly })}
            />
            <AssetMenuButton
              icon="wallet"
              label={t('home.assetFilters.hideZero')}
              hint={hideBalances ? t('home.privacy.balanceHidden') : undefined}
              checked={!hideBalances && filters.hideZero}
              disabled={hideBalances}
              onPress={() => onChange({ hideZero: !filters.hideZero })}
            />
            <AssetMenuButton icon="plus" label={t('trustlines.add.title')} disabled={!canAddAsset} onPress={onAddAsset} />
          </>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}

function AssetMenuButton({ icon, label, hint, checked, disabled = false, onPress }: Readonly<{
  icon: AppIconName;
  label: string;
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
  onPress: () => void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const primary = checked === undefined;
  const ink = primary ? styles.assetMenuAddText : checked ? styles.assetMenuOnText : styles.assetMenuLabel;
  return (
    <Pressable
      accessibilityRole={primary ? 'button' : 'switch'}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled, checked }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.assetMenuButton,
        primary ? styles.assetMenuButtonAdd : checked ? styles.assetMenuButtonOn : undefined,
        disabled ? styles.assetMenuButtonDisabled : pressed ? styles.pressed : undefined,
      ]}
    >
      <AppIcon name={icon} size={18} color={ink.color} />
      <Text style={[styles.assetMenuLabel, ink]}>{label}</Text>
      {primary ? <AppIcon name="chevronRight" size={18} color={ink.color} /> : (
        <Text style={[styles.assetMenuState, checked && styles.assetMenuOnText]}>
          {t(checked ? 'home.assetFilters.on' : 'home.assetFilters.off')}
        </Text>
      )}
    </Pressable>
  );
}
