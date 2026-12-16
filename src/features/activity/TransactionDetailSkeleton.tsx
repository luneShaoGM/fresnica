import React from 'react';
import { View } from 'react-native';

import { SkeletonBlock } from '@ui/components/SkeletonBlock/SkeletonBlock';
import { TransactionDetailsSection } from '@ui/components/TransactionResult/TransactionDetailsSection';
import { useThemedStyles } from '@ui/theme';
import { createStyles } from './OperationDetailsScreen.styles';

export function TransactionDetailSkeleton({ layout, label }: Readonly<{
  layout: 'standard' | 'swap';
  label: string;
}>) {
  const styles = useThemedStyles(createStyles);
  const amount = (
    <View style={styles.heroAssetAmount}>
      <SkeletonBlock style={styles.skeletonToken} />
      <SkeletonBlock style={styles.skeletonAmount} />
    </View>
  );
  return (
    <View accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }} accessibilityLabel={label}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.hero}>
          <SkeletonBlock style={styles.skeletonTitle} />
          {layout === 'swap' ? (
            <View style={styles.swapAmounts} testID="transaction-skeleton-swap-legs">
              <SkeletonBlock style={styles.skeletonLabel} />
              {amount}
              <View style={styles.swapDivider}><View style={styles.swapLine} /></View>
              <SkeletonBlock style={styles.skeletonLabel} />
              {amount}
            </View>
          ) : (
            <>
              <SkeletonBlock style={styles.skeletonHeroIcon} />
              <SkeletonBlock style={styles.skeletonAmount} />
              <SkeletonBlock style={styles.skeletonLabel} />
            </>
          )}
          <SkeletonBlock style={styles.skeletonTitle} />
        </View>
        <View style={styles.detailsInset}>
          <TransactionDetailsSection rows={[0, 1, 2, 3].map(row => (
            <View key={row} style={[styles.row, styles.skeletonRow]}>
              <SkeletonBlock style={styles.skeletonLabel} />
              <SkeletonBlock style={styles.skeletonValue} />
            </View>
          ))} />
          <SkeletonBlock style={styles.skeletonAction} />
          <SkeletonBlock style={styles.skeletonAction} />
        </View>
      </View>
    </View>
  );
}
