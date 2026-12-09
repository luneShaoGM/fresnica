import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { createStyles } from './styles';

/** Decorative shape; the containing region owns its single loading announcement. */
export function SkeletonBlock({ style }: Readonly<{ style: StyleProp<ViewStyle> }>) {
  const styles = useThemedStyles(createStyles);
  return <View style={[styles.shape, style, styles.fill]} />;
}
