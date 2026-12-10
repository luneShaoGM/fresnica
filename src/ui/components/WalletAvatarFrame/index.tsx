import React from 'react';
import { View } from 'react-native';

import { useAppTheme, useThemedStyles } from '@ui/theme';

import { walletAvatarGeometry, createStyles } from './styles';

export function WalletAvatarFrame({
  size,
  children,
}: React.PropsWithChildren<Readonly<{ size: number }>>) {
  const styles = useThemedStyles(createStyles);
  const geometry = walletAvatarGeometry(size, useAppTheme().radii.lg);
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.frame, geometry]}>
      {children}
    </View>
  );
}
