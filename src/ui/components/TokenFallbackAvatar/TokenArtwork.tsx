import React from 'react';
import { Image, View, type ImageProps } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import { createStyles, tokenAvatarFrame } from './styles';

type Props = Pick<ImageProps, 'source' | 'onError' | 'resizeMode'> & Readonly<{
  small?: boolean;
  size?: number;
}>;

export function TokenArtwork({ source, onError, resizeMode = 'contain', small = false, size }: Props) {
  const styles = useThemedStyles(createStyles);
  const frame = tokenAvatarFrame(small, size);
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.frame, frame]}
    >
      <Image source={source} resizeMode={resizeMode} onError={onError} style={styles.image} />
      <View pointerEvents="none" style={[styles.outline, small && styles.smallOutline, { borderRadius: frame.borderRadius }]} />
    </View>
  );
}
