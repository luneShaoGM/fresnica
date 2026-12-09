import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { HistoryAsset } from '@capabilities/history/types';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import { activityPairIconSize, type createStyles } from './styles';

type RowStyles = ReturnType<typeof createStyles>;

export function renderActivityListItem({
  label, onOpen, children, styles, itemKey, first = true, last = true, disabled = false,
}: React.PropsWithChildren<{
  label: string;
  itemKey?: string;
  onOpen: () => void;
  styles: RowStyles;
  first?: boolean;
  last?: boolean;
  disabled?: boolean;
}>) {
  return (
    <Pressable
      key={itemKey}
      accessible
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      onPress={onOpen}
      style={({ pressed }) => [
        styles.activityRow,
        first && styles.activityRowFirst,
        last && styles.activityRowLast,
        pressed && styles.pressed,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function renderActivityAssetPair(
  first: HistoryAsset, second: HistoryAsset, active: boolean, styles: RowStyles,
) {
  return (
    <View style={styles.assetPair}>
      <View style={[styles.pairLayer, styles.pairFirst]}>
        <TokenAssetIcon asset={first} active={active} size={activityPairIconSize} resizeMode="cover" />
      </View>
      <View style={[styles.pairLayer, styles.pairSecond]}>
        <TokenAssetIcon asset={second} active={active} size={activityPairIconSize} resizeMode="cover" />
      </View>
    </View>
  );
}

export function renderActivityIdentity(title: string, secondary: string, styles: RowStyles, extra?: React.ReactNode, secondaryLines = 1) {
  return (
    <View style={styles.activityIdentity}>
      <Text numberOfLines={1} ellipsizeMode="middle" style={styles.activityTitle}>{title}</Text>
      <Text numberOfLines={secondaryLines} ellipsizeMode="tail" style={styles.activitySecondary}>{secondary}</Text>
      {extra}
    </View>
  );
}

export function renderActivityAmount(
  value: string, asset: HistoryAsset, active: boolean, styles: RowStyles,
  tone?: 'positive' | 'negative' | 'neutral',
) {
  return (
    <>
      <Text style={[styles.activityAmount, tone === 'positive' ? styles.amountPositive : tone === 'negative' ? styles.amountNegative : undefined]}>
        {value}
      </Text>
      <View style={styles.assetCaption}>
        <Text style={styles.activityAsset}>{asset.code}</Text>
        <View style={styles.captionIcon}>
          <View style={styles.captionIconScale}>
            <TokenAssetIcon asset={asset} active={active} small />
          </View>
        </View>
      </View>
    </>
  );
}
