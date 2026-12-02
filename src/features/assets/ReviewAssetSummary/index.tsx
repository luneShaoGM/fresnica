import React from 'react';
import { Text, View } from 'react-native';
import type { StellarPaymentAsset } from '@capabilities/stellar/types';
import { ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { useThemedStyles } from '@ui/theme';
import { TokenAssetIcon } from '../TokenAssetIcon';
import { createStyles } from './styles';

export function ReviewAssetSummary({
  label,
  amount,
  asset,
  active,
  forceFullIssuer,
}: Readonly<{
  label: string;
  amount: string;
  asset: StellarPaymentAsset;
  active: boolean;
  forceFullIssuer?: boolean;
}>) {
  const styles = useThemedStyles(createStyles);
  const code = asset.kind === 'native' ? 'XLM' : asset.code;
  return (
    <View style={styles.card}>
      <TokenAssetIcon asset={asset.kind === 'native' ? { kind: 'native', code } : asset} active={active} size={36} />
      <View style={styles.body}>
        <Text style={styles.label}>{label}</Text>
        <Text selectable style={styles.amount}>
          {amount} {code}
        </Text>
        {asset.kind === 'credit' ? (
          <ReviewPublicValue value={asset.issuer} style={styles.issuer} forceFull={forceFullIssuer} />
        ) : null}
      </View>
    </View>
  );
}
