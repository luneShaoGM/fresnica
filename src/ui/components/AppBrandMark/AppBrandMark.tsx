import React from 'react';
import { Image } from 'react-native';
import { styles } from './styles';

// Local owner-approved rocket mark; native package selection handles device density.
export function AppBrandMark({ variant = 'standard', size }: Readonly<{ variant?: 'standard' | 'actions'; size?: number }> = {}) {
  return (
    <Image
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      resizeMode="contain"
      source={variant === 'actions'
        ? require('../../assets/brand/fresnicaActionsMark.png')
        : require('../../assets/brand/fresnicaMark.png')}
      style={size === undefined ? styles.mark : [styles.mark, { width: size, height: size }]}
    />
  );
}
