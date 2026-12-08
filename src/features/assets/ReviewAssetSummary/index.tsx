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
  issuerDisplay,
  layout = 'card',
}: Readonly<{
  label?: string;
  layout?: 'card' | 'centered' | 'compact-centered';
  amount: string;
  asset: StellarPaymentAsset;
  active: boolean;
  forceFullIssuer?: boolean;
  issuerDisplay?: string;
}>) {
  const styles = useThemedStyles(createStyles);
  const compact = layout === 'compact-centered';
  const centered = layout !== 'card';
  const issuerStyle = centered ? styles.centeredIssuer : styles.issuer;
  const code = asset.kind === 'native' ? 'XLM' : asset.code;
  const icon = (
    <TokenAssetIcon asset={asset.kind === 'native' ? { kind: 'native', code } : asset} active={active} size={compact ? 30 : 36} />
  );
  const visibleIssuer = issuerDisplay !== undefined && asset.kind === 'credit' && forceFullIssuer
    ? asset.issuer
    : issuerDisplay;
  const issuer =
    asset.kind !== 'credit' ? null : visibleIssuer !== undefined ? (
      <Text
        selectable
        accessibilityLabel={visibleIssuer === asset.issuer ? asset.issuer : `${visibleIssuer}, ${asset.issuer}`}
        style={issuerStyle}
      >
        {visibleIssuer}
      </Text>
    ) : (
      <ReviewPublicValue value={asset.issuer} style={issuerStyle} forceFull={forceFullIssuer} />
    );

  if (centered) {
    return (
      <View style={[styles.centered, compact && styles.compactCentered]}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <View style={styles.centeredAmountRow}>
          {icon}
          <Text selectable style={[styles.centeredAmount, compact && styles.compactCenteredAmount]}>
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
