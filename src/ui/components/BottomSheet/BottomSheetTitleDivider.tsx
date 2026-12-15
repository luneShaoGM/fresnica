import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useThemedStyles } from '@ui/theme';

import { createStyles } from './styles';

/** Also used by sheets with specialized headers that cannot use the default title row. */
export function BottomSheetTitleDivider({ style }: Readonly<{ style?: StyleProp<ViewStyle> }>) {
  const styles = useThemedStyles(createStyles);
  return <View accessible={false} style={[styles.titleDivider, style]} />;
}
