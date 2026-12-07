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
  layout = 'card',
}: Readonly<{
  label?: string;
  layout?: 'card' | 'centered';
  amount: string;
  asset: StellarPaymentAsset;
  active: boolean;
  forceFullIssuer?: boolean;
}>) {
  const styles = useThemedStyles(createStyles);
  const code = asset.kind === 'native' ? 'XLM' : asset.code;
  const icon = (
    <TokenAssetIcon asset={asset.kind === 'native' ? { kind: 'native', code } : asset} active={active} size={36} />
  );
  const issuer =
    asset.kind === 'credit' ? (
      <ReviewPublicValue
        value={asset.issuer}
        style={layout === 'centered' ? styles.centeredIssuer : styles.issuer}
        forceFull={forceFullIssuer}
      />
    ) : null;

  if (layout === 'centered') {
    return (
      <View style={styles.centered}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <View style={styles.centeredAmountRow}>
          {icon}
          <Text selectable style={styles.centeredAmount}>
            {amount} <Text style={styles.centeredCode}>{code}</Text>
          </Text>
        </View>
        {issuer}
      </View>
    );
  }

  return (
    <View style={styles.card}>
      {icon}
      <View style={styles.body}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <Text selectable style={styles.amount}>
          {amount} {code}
        </Text>
        {issuer}
      </View>
    </View>
  );
}
