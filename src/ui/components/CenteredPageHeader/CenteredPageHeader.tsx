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
  expanded?: boolean;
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
      accessibilityState={{ disabled, busy: !!action.busy, ...(action.expanded === undefined ? {} : { expanded: action.expanded }) }}
      disabled={disabled}
      focusable
      onPress={action.onPress}
      style={({ pressed }) => [styles.headerControl, styles.action,
        pressed && !disabled && !action.icon && styles.headerControlFeedback]}
    >
      {action.busy ? (
        <ActivityIndicator color={styles.actionText.color} />
      ) : (
        action.icon ? ({ pressed }) => iconWithFeedback(action.icon, (pressed || action.expanded === true) && !disabled, styles)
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
  compact?: boolean;
  action?: HeaderAction;
  actions?: readonly HeaderAction[];
}>;

export function CenteredPageHeader({
  title,
  backLabel,
  onBack,
  backDisabled = false,
  close = false,
  compact = false,
  iconStyle,
  contentAligned = false,
  action,
  actions,
}: Props) {
  const styles = useThemedStyles(createStyles);
  const side = compact ? styles.compactSide : styles.side;

  const actionCount = actions?.length ?? 0;
  const slots = actionCount > 1 ? { width: actionCount * styles.headerControl.minWidth } : undefined;
  const back = onBack ? (
    <Pressable
      accessibilityLabel={backLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: backDisabled }}
      disabled={backDisabled}
      onPress={onBack}
      style={[styles.headerControl, side, (compact || contentAligned) && styles.alignStart]}
    >
      {({ pressed }) => iconWithFeedback(
        compact || iconStyle === 'lucide' ? (
          <AppIcon name={close ? 'close' : 'arrowLeft'} color={styles.backGlyph.color} size={24} />
        ) : (
          <Text accessible={false} allowFontScaling={false} style={styles.backGlyph}>{close ? '×' : '‹'}</Text>
        ), pressed && !backDisabled, styles,
      )}
    </Pressable>
  ) : <View style={side} />;
  return (
    <View style={compact ? [styles.header, styles.compactHeader] : contentAligned ? [styles.header, styles.contentAligned] : styles.header}>
      {slots ? <View style={[side, slots, styles.alignStart]}>{back}</View> : back}
      <Text accessibilityRole="header" style={compact ? [styles.title, styles.compactTitle] : styles.title}>
        {title}
      </Text>
      <View style={slots ? [side, slots, styles.inlineActions] : compact || contentAligned ? [side, styles.alignEnd] : side}>
        {actions
          ? actions.map(item => <HeaderActionButton key={item.label} action={item} />)
          : action ? <HeaderActionButton action={action} /> : null}
      </View>
    </View>
  );
}
