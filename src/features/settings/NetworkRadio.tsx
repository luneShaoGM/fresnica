import React from 'react';
import { View } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { createStyles } from './NetworkSwitchModal.styles';

export function NetworkRadio({ checked }: Readonly<{ checked: boolean }>) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.radio, checked ? styles.checked : undefined]}>
      {checked ? <View style={styles.radioDot} /> : null}
    </View>
  );
}
