import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { AppIcon } from '@ui/components/AppIcon';
import { useThemedStyles } from '@ui/theme';

import { createStyles } from '../styles';

type Props = Readonly<{
  networkLabel: string;
  onPress?: () => void;
}>;

export function NetworkStatus({ networkLabel, onPress }: Props) {
  const styles = useThemedStyles(createStyles);
  const enabled = typeof onPress === 'function';

  return (
    <Pressable
      accessibilityHint={
        enabled ? 'Change network' : 'Network switching is unavailable in the current product configuration'
      }
      accessibilityLabel={`Network ${networkLabel}`}
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.networkButton,
        !enabled ? styles.networkButtonDisabled : undefined,
        pressed && enabled ? styles.networkPressed : undefined,
      ]}
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.networkDot} />
      <Text style={[styles.networkText, !enabled ? styles.networkTextDisabled : undefined]}>
        {networkLabel}
      </Text>
      {enabled ? <AppIcon name="chevronDown" size={12} color={styles.networkText.color} /> : null}
    </Pressable>
  );
}
