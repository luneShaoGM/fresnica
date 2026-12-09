import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { AppIcon } from '../AppIcon';
import { createStyles } from './styles';

type HeaderAction = Readonly<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  icon?: React.ReactNode;
}>;

export function headerRefreshAction(action: Omit<HeaderAction, 'icon'>): HeaderAction {
  return { ...action, icon: <AppIcon name="refresh" size={20} /> };
}

// Anchor feedback to the glyph, not the larger, edge-aligned navigation slot.
function iconWithFeedback(icon: React.ReactNode, pressed: boolean, styles: ReturnType<typeof createStyles>) {
  return (
    <View pointerEvents="none" style={styles.iconAnchor}>
      {pressed ? <View accessible={false} style={[styles.iconFeedback, styles.headerControlFeedback]} /> : null}
      {icon}
    </View>
  );
}

export function HeaderActionButton({ action }: Readonly<{ action: HeaderAction }>) {
  const styles = useThemedStyles(createStyles);
  const disabled = !!(action.disabled || action.busy);
  return (
    <Pressable
      accessibilityLabel={action.label}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy: !!action.busy }}
      disabled={disabled}
      focusable
      onPress={action.onPress}
      style={({ pressed }) => [styles.headerControl, styles.action,
        pressed && !disabled && !action.icon && styles.headerControlFeedback]}
    >
      {action.busy ? (
        <ActivityIndicator color={styles.actionText.color} />
      ) : (
        action.icon ? ({ pressed }) => iconWithFeedback(action.icon, pressed && !disabled, styles)
          : <Text style={styles.actionText}>{action.label}</Text>
      )}
    </Pressable>
  );
}

type Props = Readonly<{
  title: string;
  backLabel: string;
  onBack?: () => void;
  backDisabled?: boolean;
  close?: boolean;
  iconStyle?: 'lucide';
  contentAligned?: boolean;
  action?: HeaderAction;
}>;

export function CenteredPageHeader({
  title,
  backLabel,
  onBack,
  backDisabled = false,
  close = false,
  iconStyle,
  contentAligned = false,
  action,
}: Props) {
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
          style={[styles.headerControl, styles.side, contentAligned && styles.alignStart]}
        >
          {({ pressed }) => iconWithFeedback(
            iconStyle === 'lucide' ? (
              <AppIcon name={close ? 'close' : 'arrowLeft'} color={styles.backGlyph.color} size={24} />
            ) : (
              <Text accessible={false} allowFontScaling={false} style={styles.backGlyph}>{close ? '×' : '‹'}</Text>
            ), pressed && !backDisabled, styles,
          )}
        </Pressable>
      ) : (
        <View style={styles.side} />
      )}
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <View style={contentAligned ? [styles.side, styles.alignEnd] : styles.side}>
        {action ? <HeaderActionButton action={action} /> : null}
      </View>
    </View>
  );
}
