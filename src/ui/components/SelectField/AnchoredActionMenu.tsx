import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { AppIcon, type AppIconName } from '../AppIcon';
import { SelectPopup } from './SelectOverlay';
import { createStyles } from './styles';

export type AnchoredAction = Readonly<{
  id: string;
  label: string;
  accessibilityLabel?: string;
  icon: AppIconName;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}>;

/** A command menu uses the same scoped anchored popup as selectors, without a second modal. */
export function AnchoredActionMenu({ scopeKey, label, actions, disabled = false }: Readonly<{
  scopeKey: string;
  label: string;
  actions: readonly AnchoredAction[];
  disabled?: boolean;
}>) {
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const preferredOption = useRef<React.ComponentRef<typeof View>>(null);
  const generation = useRef(0);
  const session = generation.current;
  const open = useRef(false);
  const current = useRef({ scopeKey, actions, disabled });
  current.current = { scopeKey, actions, disabled };
  const availableKey = JSON.stringify(actions.map(action => [action.id, !!action.disabled]));
  const visible = expanded && !disabled && actions.length > 0;
  const close = useCallback(() => {
    ++generation.current;
    open.current = false;
    setExpanded(false);
  }, []);
  useLayoutEffect(() => { close(); }, [close, scopeKey, disabled, availableKey]);
  useLayoutEffect(() => () => { open.current = false; ++generation.current; }, []);
  const choose = (id: string) => {
    const latest = current.current;
    const action = latest.actions.find(option => option.id === id);
    if (!open.current || generation.current !== session || latest.scopeKey !== scopeKey || latest.disabled ||
        !action || action.disabled || (AppState.currentState != null && AppState.currentState !== 'active')) return;
    close();
    action.onPress();
  };
  if (!actions.length) return null;
  const first = actions.find(action => !action.disabled)?.id;
  return (
    <>
      <Pressable ref={anchor} collapsable={false}
        accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ expanded: visible, disabled }} disabled={disabled}
        onPress={() => {
          if (current.current.disabled || !current.current.actions.length) return;
          if (open.current) close();
          else { ++generation.current; open.current = true; setExpanded(true); }
        }}
        style={({ pressed }) => [styles.commandTrigger, disabled && styles.disabled, pressed && styles.pressed]}>
        <AppIcon name="ellipsis" size={20} color={styles.commandGlyph.color} />
      </Pressable>
      {visible ? (
        <SelectPopup anchor={anchor} preferredOption={preferredOption} compact
          desiredHeight={actions.length * 52 + 16} dismiss={close}>
          {actions.map(action => (
            <Pressable key={action.id} ref={action.id === first ? preferredOption : undefined}
              accessibilityRole="button" accessibilityLabel={action.accessibilityLabel ?? action.label}
              accessibilityState={{ disabled: !!action.disabled }} disabled={action.disabled}
              onPress={() => choose(action.id)}
              style={({ pressed }) => [styles.option, action.disabled && styles.disabled, pressed && styles.pressed]}>
              <AppIcon name={action.icon} size={18} color={action.danger ? styles.commandDanger.color : styles.commandGlyph.color} />
              <View style={styles.copy}>
                <Text style={[styles.value, action.danger && styles.commandDanger]}>{action.label}</Text>
              </View>
            </Pressable>
          ))}
        </SelectPopup>
      ) : null}
    </>
  );
}
