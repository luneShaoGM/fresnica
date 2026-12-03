import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { createStyles } from './styles';

type Props = Readonly<{
  title: string;
  backLabel: string;
  onBack?: () => void;
  backDisabled?: boolean;
  close?: boolean;
  action?: Readonly<{ label: string; onPress: () => void; disabled?: boolean; busy?: boolean }>;
}>;

export function CenteredPageHeader({ title, backLabel, onBack, backDisabled = false, close = false, action }: Props) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable
          accessibilityLabel={backLabel}
          accessibilityRole="button"
          accessibilityState={{ disabled: backDisabled }}
          disabled={backDisabled}
          onPress={onBack}
          style={styles.side}
        >
          <Text accessible={false} allowFontScaling={false} style={styles.backGlyph}>
            {close ? '×' : '‹'}
          </Text>
        </Pressable>
      ) : <View style={styles.side} />}
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <View style={styles.side}>
        {action ? (
          <Pressable
            accessibilityLabel={action.label}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!(action.disabled || action.busy), busy: !!action.busy }}
            disabled={action.disabled || action.busy}
            onPress={action.onPress}
            style={styles.action}
          >
            {action.busy ? (
              <ActivityIndicator color={styles.actionText.color} />
            ) : (
              <Text style={styles.actionText}>{action.label}</Text>
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
