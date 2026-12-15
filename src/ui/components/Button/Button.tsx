import React, { useContext } from 'react';
import { FeedbackContext } from '@ui/feedback';
import {ActivityIndicator, Pressable, Text} from 'react-native';

import {useThemedStyles} from '@ui/theme';

import {createStyles} from './styles';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export type ButtonProps = Readonly<{
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: ButtonVariant;
  size?: 'compact';
}>;

export function Button({label, accessibilityLabel, onPress, disabled, loading = false, variant = 'primary', size}: ButtonProps) {
  const styles = useThemedStyles(createStyles);
  const feedback = useContext(FeedbackContext);
  const blocked = disabled || loading;
  const textStyle = buttonTextStyle(styles, variant);

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!blocked, busy: loading }}
      disabled={blocked}
      onPress={blocked ? undefined : feedback ? () => { feedback(); onPress(); } : onPress}
      style={({pressed}) => [
        styles.base,
        size === 'compact' && styles.compact,
        buttonStyle(styles, variant),
        pressed && !blocked ? styles.pressed : undefined,
        blocked && !loading ? styles.disabled : undefined,
        loading ? styles.loading : undefined,
      ]}>
      {loading ? <ActivityIndicator accessible={false} color={textStyle.color} size="small" /> : null}
      <Text style={[styles.text, size === 'compact' && styles.compactText, textStyle]}>{label}</Text>
    </Pressable>
  );
}

function buttonStyle(styles: ReturnType<typeof createStyles>, variant: ButtonVariant) {
  switch (variant) {
    case 'primary':
      return styles.primary;
    case 'secondary':
      return styles.secondary;
    case 'ghost':
      return styles.ghost;
  }
}

function buttonTextStyle(styles: ReturnType<typeof createStyles>, variant: ButtonVariant) {
  switch (variant) {
    case 'primary':
      return styles.primaryText;
    case 'secondary':
      return styles.secondaryText;
    case 'ghost':
      return styles.ghostText;
  }
}
