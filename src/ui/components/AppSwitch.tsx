import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, I18nManager, Pressable, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import { createStyles } from './AppSwitch.styles';

type Props = Readonly<{
  value: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
  accessibilityHint?: string;
  onValueChange: (value: boolean) => void;
}>;

export function AppSwitch({ value, disabled = false, accessibilityLabel, accessibilityHint, onValueChange }: Props) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessible accessibilityRole="switch" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: value, disabled }} disabled={disabled}
      onPress={disabled ? undefined : () => onValueChange(!value)}
      style={({ pressed }) => [styles.touch, disabled ? styles.disabled : pressed && styles.pressed]}
    >
      <AppSwitchIndicator value={value} />
    </Pressable>
  );
}

// Settings' whole row already owns the accessibility and activation. Keep the same visual without a second control.
export function AppSwitchIndicator({ value, pressed = false, disabled = false }: Readonly<{
  value: boolean;
  pressed?: boolean;
  disabled?: boolean;
}>) {
  const styles = useThemedStyles(createStyles);
  const [position] = useState(() => new Animated.Value(value ? 1 : 0));
  const [animate, setAnimate] = useState(false);
  const previous = useRef(value);
  const translateX = React.useMemo(() => position.interpolate({ inputRange: [0, 1], outputRange: [0, I18nManager.isRTL ? -16 : 16] }), [position]);
  useEffect(() => {
    let active = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', reduced => {
      changed = true;
      setAnimate(!reduced);
    });
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (active && !changed) setAnimate(!reduced);
    }, () => { /* The static presentation is safe when the preference is unavailable. */ });
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    const next = value ? 1 : 0;
    const moving = animate && previous.current !== value;
    previous.current = value;
    if (!moving) {
      position.setValue(next);
      return;
    }
    const animation = Animated.timing(position, { toValue: next, duration: 150, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [animate, position, value]);
  return (
    <View
      accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={[styles.track, value ? styles.on : styles.off, disabled ? styles.disabled : pressed && styles.pressed]}
    >
      <Animated.View style={[styles.thumb, { transform: [{ translateX }] }]} />
    </View>
  );
}
