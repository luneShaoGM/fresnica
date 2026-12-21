import React, { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { useLocalization } from '../../../locale';
import { useAppTheme } from '../../theme';
import { AppIcon } from '../AppIcon';
import { styles } from './styles';

export function useSensitiveInputVisibility(enabled: boolean, disabled: boolean) {
  const [revealed, setRevealed] = useState(false);
  const hide = useCallback(() => setRevealed(false), []);
  useEffect(() => {
    if (!enabled || disabled) hide();
  }, [enabled, disabled, hide]);
  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') hide();
    });
    return () => subscription.remove();
  }, [enabled, hide]);

  return {
    visible: enabled && !disabled && revealed,
    hide,
    toggle: () => {
      if (enabled && !disabled && (AppState.currentState == null || AppState.currentState === 'active')) {
        setRevealed(value => !value);
      }
    },
  };
}

export function SensitiveInputVisibility({ children, disabled, fieldLabel, visible, onToggle }: Readonly<{
  children: ReactNode;
  disabled: boolean;
  fieldLabel?: string;
  visible: boolean;
  onToggle(): void;
}>) {
  const { t } = useLocalization();
  const theme = useAppTheme();
  const accessibilityLabel = fieldLabel
    ? t(visible ? 'sensitive.input.hideField' : 'sensitive.input.showField', { field: fieldLabel })
    : t(visible ? 'passphrase.input.hide' : 'passphrase.input.show');
  return (
    <View>
      {children}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onToggle}
        style={styles.eye}
      >
        <AppIcon name={visible ? 'eyeOff' : 'eye'} size={18} color={theme.colors.textSecondary} />
      </Pressable>
    </View>
  );
}
