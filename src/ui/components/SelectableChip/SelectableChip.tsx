import React from 'react';
import { Pressable, Text } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import { createStyles } from './styles';

export type SelectableChipProps = Readonly<{
  label: string;
  selected: boolean;
  onPress: () => void;
  size?: 'compact' | 'regular';
  appearance?: 'filter';
  accessibilityRole?: 'button' | 'radio';
  disabled?: boolean;
}>;

export function SelectableChip({
  label,
  selected,
  onPress,
  size = 'regular',
  appearance,
  accessibilityRole = 'button',
  disabled = false,
}: SelectableChipProps) {
  const styles = useThemedStyles(createStyles);
  const filter = appearance === 'filter';

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        filter ? styles.filter : size === 'compact' ? styles.compact : styles.regular,
        selected ? (filter ? styles.filterSelected : styles.selected) : undefined,
        pressed && !disabled ? styles.pressed : undefined,
        disabled ? styles.disabled : undefined,
      ]}
    >
      <Text
        style={[
          styles.text,
          filter ? styles.filterText : size === 'compact' ? styles.compactText : styles.regularText,
          selected ? (filter ? styles.filterSelectedText : styles.selectedText) : undefined,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
