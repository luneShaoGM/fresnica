import React from 'react';
import { Text, View, type TextStyle } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import { formatPublicAddress } from '../../formatPublicAddress';
import { createStyles } from './styles';

export function AccountIdentity({
  address,
  name,
  avatar,
  label,
  nameAccessory,
  supportingText,
  fullAddress = false,
  showAddress = true,
  addressAccessibilityLabel = address,
  addressContent,
  stacked = false,
}: Readonly<{
  address: string;
  name: string;
  avatar: React.ReactNode;
  label?: string;
  nameAccessory?: React.ReactNode;
  supportingText?: string;
  fullAddress?: boolean;
  showAddress?: boolean;
  addressAccessibilityLabel?: string;
  addressContent?: (style: TextStyle) => React.ReactNode;
  stacked?: boolean;
}>) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={stacked ? styles.accountIdentityStack : styles.accountIdentityRow}>
      {avatar}
      <View style={[styles.accountIdentityText, stacked && styles.accountIdentityTextStack]}>
        <View style={[styles.accountIdentityHeading, stacked && styles.accountIdentityHeadingStack]}>
          {label ? <Text style={styles.label}>{label}</Text> : null}
          <Text numberOfLines={2} style={[styles.name, styles.accountIdentityName, stacked && styles.accountIdentityNameStack]}>
            {name}
          </Text>
          {nameAccessory}
        </View>
        {showAddress && (addressContent?.(styles.accountAddress) ?? (
          <Text
            accessibilityLabel={addressAccessibilityLabel}
            numberOfLines={fullAddress ? 0 : 1}
            ellipsizeMode="middle"
            style={styles.accountAddress}
          >
            {fullAddress ? address : formatPublicAddress(address)}
          </Text>
        ))}
        {supportingText ? <Text style={styles.label}>{supportingText}</Text> : null}
      </View>
    </View>
  );
}
