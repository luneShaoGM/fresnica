import React from 'react';
import { Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { SkeletonBlock } from '../SkeletonBlock/SkeletonBlock';
import { createStyles } from './styles';

const LIST_ROWS = [0, 1, 2] as const;
const DETAIL_ROWS = [0, 1] as const;

/** A non-interactive placeholder for an initial data region with no content. */
export function ListLoadingPlaceholder({
  title,
  message,
  layout = 'list',
}: Readonly<{ title: string; message?: string; layout?: 'list' | 'detail' }>) {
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
        {(layout === 'list' ? LIST_ROWS : DETAIL_ROWS).map(row => (
          <View key={row} style={styles.row}>
            {layout === 'list' ? <SkeletonBlock style={styles.icon} /> : null}
            <View style={styles.lines}>
              <SkeletonBlock style={styles.primaryLine} />
              <SkeletonBlock style={styles.secondaryLine} />
            </View>
            <SkeletonBlock style={styles.value} />
          </View>
        ))}
      </View>
    </View>
  );
}
