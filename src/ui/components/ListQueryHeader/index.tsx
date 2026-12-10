import React, { useState } from 'react';
import { Pressable, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppIcon } from '@ui/components/AppIcon';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';

import { createStyles } from './styles';

export function ListQueryHeader({
  children,
  style,
}: React.PropsWithChildren<Readonly<{ style?: StyleProp<ViewStyle> }>>) {
  const styles = useThemedStyles(createStyles);
  return <View style={[styles.header, style]}>{children}</View>;
}

export type ListSearchFieldProps = Readonly<{
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}>;

/** Owns only the field and its clear action. The feature owns the search and filters. */
export function ListSearchField({
  label,
  value,
  onChangeText,
  placeholder = label,
  accessibilityHint,
  disabled = false,
  style,
}: ListSearchFieldProps) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, focused && !disabled && styles.focused, disabled && styles.disabled, style]}>
      <AppIcon name="search" size={18} color={styles.glyph.color} />
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled }}
        editable={!disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        placeholder={placeholder}
        placeholderTextColor={styles.glyph.color}
        value={value}
        onChangeText={onChangeText}
        style={styles.input}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.clearSearch')}
          disabled={disabled}
          onPress={() => onChangeText('')}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
        >
          <AppIcon name="close" size={16} color={styles.glyph.color} />
        </Pressable>
      ) : null}
    </View>
  );
}
