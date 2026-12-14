import React, { useContext } from 'react';
import { FeedbackContext } from '@ui/feedback';
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { AppIcon } from '../AppIcon';

import { createStyles } from './styles';

export type ListRowProps = Readonly<{
  title: string;
  subtitle?: string;
  wrapSubtitle?: boolean;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  selected?: boolean;
  navigation?: boolean;
  appearance?: 'settings' | 'security';
  last?: boolean;
}>;

export function ListRow({ title, subtitle, wrapSubtitle = false, leading, trailing, onPress, disabled, selected, navigation, appearance, last }: ListRowProps) {
  const styles = useThemedStyles(createStyles);
  const feedback = useContext(FeedbackContext);
  const settings = appearance === 'settings';
  const detail = appearance === 'security';
  const row = [styles.row, settings ? styles.settingsRow : detail ? styles.securityRow : undefined, last ? styles.last : undefined];
  const content = (
    <>
      {leading ? <View style={[styles.leading, appearance ? styles.compactLeading : undefined]}>{leading}</View> : null}
      <View style={[styles.identity, settings ? styles.settingsIdentity : detail ? styles.securityIdentity : undefined]}>
        <Text style={[styles.title, settings ? styles.settingsTitle : detail ? styles.securityTitle : undefined]}>{title}</Text>
        {subtitle ? <Text numberOfLines={settings && !wrapSubtitle ? 1 : undefined} style={[styles.subtitle, settings ? styles.settingsSubtitle : detail ? styles.securitySubtitle : undefined]}>{subtitle}</Text> : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {navigation && onPress ? (
        <AppIcon name="chevronRight" size={settings ? 17 : detail ? 16 : 18} color={styles.trailingIcon.color} />
      ) : selected ? (
        <AppIcon name="check" size={18} color={styles.selectedIcon.color} />
      ) : null}
    </>
  );
  if (!onPress) {
    return <View style={row}>{content}</View>;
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
        row,
        selected ? styles.selected : undefined,
        pressed && !disabled ? styles.pressed : undefined,
        disabled ? styles.disabled : undefined,
      ]}
    >
      {content}
    </Pressable>
  );
}
