import React from 'react';
import { Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import type { ScreenProps } from '../Screen';
import { createPrimaryTabStyles } from './styles';

// The tab bar owns the bottom inset. The screen and its header share the top surface.
export const primaryTabScreenProps = {
  scrollable: false,
  contentInset: 'none',
  safeAreaEdges: ['top', 'right', 'left'],
  safeAreaTone: 'surface',
  safeAreaFromProvider: true,
} as const satisfies Pick<ScreenProps, 'scrollable' | 'contentInset' | 'safeAreaEdges' | 'safeAreaTone' | 'safeAreaFromProvider'>;

export function PrimaryTabHeader({
  title,
  mark,
  children,
}: React.PropsWithChildren<Readonly<{ title: string; mark?: React.ReactNode }>>) {
  const styles = useThemedStyles(createPrimaryTabStyles);
  return (
    <View style={styles.header}>
      <View style={styles.identity}>
        {mark}
        <Text accessibilityRole="header" style={styles.title} numberOfLines={2}>{title}</Text>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}
