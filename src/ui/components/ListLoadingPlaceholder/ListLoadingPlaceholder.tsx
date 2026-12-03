import React from 'react';
import { Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { createStyles } from './styles';

export function ListLoadingPlaceholder({ title, message }: Readonly<{ title: string; message?: string }>) {
  const styles = useThemedStyles(createStyles);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
      accessibilityLabel={message ? `${title} ${message}` : title}
      style={styles.container}
    >
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[0, 1, 2].map(row => (
          <View key={row} style={styles.row}>
            <View style={styles.icon} />
            <View style={styles.lines}>
              <View style={styles.primaryLine} />
              <View style={styles.secondaryLine} />
            </View>
            <View style={styles.value} />
          </View>
        ))}
      </View>
    </View>
  );
}
