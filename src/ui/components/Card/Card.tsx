import React from 'react';
import {Text, View, type StyleProp, type ViewStyle} from 'react-native';

import {useThemedStyles} from '@ui/theme';

import {createStyles} from './styles';

export type CardProps = React.PropsWithChildren<
  Readonly<{
    title?: string;
    description?: string;
    inset?: boolean;
    style?: StyleProp<ViewStyle>;
  }>
>;

export function Card({title, description, inset = true, style, children}: CardProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={[styles.card, inset && styles.inset, style]}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {children}
    </View>
  );
}
