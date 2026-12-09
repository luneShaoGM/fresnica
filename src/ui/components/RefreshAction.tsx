import React from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';
import { useAppTheme, useThemedStyles } from '@ui/theme';
import { createStyles } from './RefreshAction.styles';

export function RefreshAction({
  label,
  onPress,
  busy = false,
  disabled = false,
  subtle = false,
}: Readonly<{ label: string; onPress: () => void; busy?: boolean; disabled?: boolean; subtle?: boolean }>) {
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: disabled || busy }}
      disabled={disabled || busy}
      focusable
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.headerControl, pressed && !disabled && !busy && styles.headerControlFeedback]}
    >
      {busy ? (
        <ActivityIndicator color={subtle ? theme.colors.textSecondary : theme.colors.actionPrimary} />
      ) : (
        <Text style={subtle ? [styles.glyph, styles.subtleGlyph] : styles.glyph} accessible={false}>
          ↻
        </Text>
      )}
    </Pressable>
  );
}
