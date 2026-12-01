import React, { useContext } from 'react';
import { FeedbackContext } from '@ui/feedback';
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import { createStyles } from './styles';

export type ListRowProps = Readonly<{
  title: string;
  subtitle?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  selected?: boolean;
  navigation?: boolean;
}>;

export function ListRow({ title, subtitle, leading, trailing, onPress, disabled, selected, navigation }: ListRowProps) {
  const styles = useThemedStyles(createStyles);
  const feedback = useContext(FeedbackContext);
  const content = (
    <>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.identity}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {navigation && onPress ? (
        <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.chevron}>
          ›
        </Text>
      ) : null}
    </>
  );
  if (!onPress) {
    return <View style={styles.row}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled), selected: Boolean(selected) }}
      disabled={disabled}
      onPress={
        feedback && onPress
          ? () => {
              feedback();
              onPress();
            }
          : onPress
      }
      style={({ pressed }) => [
        styles.row,
        selected ? styles.selected : undefined,
        pressed && !disabled ? styles.pressed : undefined,
        disabled ? styles.disabled : undefined,
      ]}
    >
      {content}
    </Pressable>
  );
}
