import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import { createStyles } from './styles';

type Props<Value extends string> = Readonly<{
  options: readonly Readonly<{ value: Value; label: string }>[];
  value: Value;
  onValueChange: (value: Value) => void;
  optionRole?: 'button' | 'tab';
  disabled?: boolean;
}>;

export function SegmentedControl<Value extends string>({
  options,
  value,
  onValueChange,
  optionRole = 'button',
  disabled = false,
}: Props<Value>) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.track}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityLabel={option.label}
            accessibilityRole={optionRole}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => {
              if (!disabled) onValueChange(option.value);
            }}
            style={({ pressed }) => [
              styles.option,
              selected ? styles.selected : undefined,
              pressed ? styles.pressed : undefined,
            ]}
          >
            <Text style={[styles.label, selected ? styles.selectedLabel : undefined]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
