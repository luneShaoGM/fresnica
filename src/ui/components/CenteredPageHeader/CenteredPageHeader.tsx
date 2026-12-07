import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { AppIcon } from '../AppIcon';
import { createStyles } from './styles';

type Props = Readonly<{
  title: string;
  backLabel: string;
  onBack?: () => void;
  backDisabled?: boolean;
  close?: boolean;
  iconStyle?: 'lucide';
  contentAligned?: boolean;
  action?: Readonly<{ label: string; onPress: () => void; disabled?: boolean; busy?: boolean }>;
}>;

export function CenteredPageHeader({ title, backLabel, onBack, backDisabled = false, close = false, iconStyle, contentAligned = false, action }: Props) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={contentAligned ? [styles.header, styles.contentAligned] : styles.header}>
      {onBack ? (
        <Pressable
          accessibilityLabel={backLabel}
          accessibilityRole="button"
          accessibilityState={{ disabled: backDisabled }}
          disabled={backDisabled}
          onPress={onBack}
          style={contentAligned ? [styles.side, styles.alignStart] : styles.side}
        >
          {iconStyle === 'lucide' ? (
            <AppIcon name={close ? 'close' : 'arrowLeft'} color={styles.backGlyph.color} size={24} />
          ) : (
            <Text accessible={false} allowFontScaling={false} style={styles.backGlyph}>
              {close ? '×' : '‹'}
            </Text>
          )}
        </Pressable>
      ) : <View style={styles.side} />}
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <View style={contentAligned ? [styles.side, styles.alignEnd] : styles.side}>
        {action ? (
          <Pressable
            accessibilityLabel={action.label}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!(action.disabled || action.busy), busy: !!action.busy }}
            disabled={action.disabled || action.busy}
            onPress={action.onPress}
            style={contentAligned ? [styles.action, styles.edgeAction] : styles.action}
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
