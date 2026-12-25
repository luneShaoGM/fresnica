import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import { AppIcon, type AppIconName } from '../AppIcon';
import { ListSearchField } from '../ListQueryHeader';
import { SelectPopup } from './SelectOverlay';
import { createStyles } from './styles';

export type SelectOption<Value extends string> = Readonly<{
  value: Value;
  label: string;
  description?: string;
  descriptionNumberOfLines?: number;
  searchText?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
}>;

export type SelectFieldProps<Value extends string> = Readonly<{
  label: string;
  value: Value;
  options: readonly SelectOption<Value>[];
  onValueChange: (value: Value) => void;
  disabled?: boolean;
  placeholder?: string;
  leadingIcon?: AppIconName;
  iconStyle?: 'lucide';
  leading?: React.ReactNode;
  appearance?: 'asset' | 'form' | 'setting';
  search?: Readonly<{ label: string; emptyLabel: string }>;
  menuAction?: Readonly<{ label: string; onPress: () => void }>;
}>;

/** The option menu floats in the nearest screen or native sheet, not in the form layout. */
export function SelectField<Value extends string>({
  label,
  value,
  options,
  onValueChange,
  disabled = false,
  placeholder = '',
  leadingIcon,
  leading,
  appearance,
  search,
  menuAction,
}: SelectFieldProps<Value>): React.JSX.Element {
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const preferredOption = useRef<React.ComponentRef<typeof View>>(null);
  const generation = useRef(0);
  const session = generation.current;
  const open = useRef(false);
  const current = useRef({ value, options, onValueChange, disabled, menuAction });
  current.current = { value, options, onValueChange, disabled, menuAction };
  const selected = options.find(option => option.value === value);
  const visible = expanded && !disabled;
  // Identifier searches must not depend on the device's locale-specific casing rules.
  const normalizedQuery = query.trim().toLowerCase();
  const matches = options.filter(
    option =>
      !search || [option.label, option.description, option.searchText].join(' ').toLowerCase().includes(normalizedQuery),
  );
  const focusValue = matches.find(item => item.value === value)?.value ?? matches.find(item => !item.disabled)?.value;
  const close = () => {
    ++generation.current;
    open.current = false;
    setExpanded(false);
    setQuery('');
  };

  useEffect(() => {
    close();
  }, [disabled, value]);

  // A lock or route replacement must retire the menu before a delayed tap can run.
  useLayoutEffect(
    () => () => {
      open.current = false;
    },
    [],
  );

  const select = (option: SelectOption<Value>) => {
    const latest = current.current;
    const available = latest.options.find(item => item.value === option.value);
    if (!open.current || generation.current !== session || latest.value !== value || latest.disabled || !available || available.disabled ||
      (AppState.currentState != null && AppState.currentState !== 'active')) return;
    close();
    if (option.value !== latest.value) latest.onValueChange(option.value);
  };

  const triggerContent = (
    <>
      {appearance !== 'setting' ? leading ?? (leadingIcon ? <AppIcon name={leadingIcon} /> : null) : null}
      <View style={appearance === 'setting' ? styles.settingValue : styles.copy}>
        <Text style={[styles.value, appearance === 'asset' ? styles.assetName : appearance === 'setting' ? styles.settingText : undefined]}>{selected?.label ?? placeholder}</Text>
        {selected?.description ? (
          <Text numberOfLines={selected.descriptionNumberOfLines} style={styles.description}>
            {selected.description}
          </Text>
        ) : null}
      </View>
      <AppIcon name={visible ? 'chevronUp' : 'chevronDown'} size={appearance === 'asset' || appearance === 'setting' ? 16 : 18} />
    </>
  );
  const trigger = (
    <Pressable ref={anchor} collapsable={false}
      accessibilityRole="button"
      accessibilityLabel={[
        label,
        selected?.accessibilityLabel ??
          [selected?.label ?? placeholder, selected?.description].filter(Boolean).join(', '),
      ]
        .filter(Boolean)
        .join(': ')}
      accessibilityState={{ expanded: visible, disabled }}
      disabled={disabled}
      onPress={() => {
        if (current.current.disabled) return;
        if (open.current) close();
        else {
          ++generation.current;
          open.current = true;
          setExpanded(true);
        }
      }}
      style={({ pressed }) => [
        appearance === 'setting' ? styles.settingHit : styles.trigger,
        appearance === 'asset' ? styles.assetTrigger : appearance === 'form' ? styles.formTrigger : undefined,
        disabled ? styles.disabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      {appearance === 'setting' ? <View style={styles.settingTrigger}>{triggerContent}</View> : triggerContent}
    </Pressable>
  );
  return (
    <View style={styles.field} onAccessibilityEscape={visible ? close : undefined}>
      {appearance === 'setting' ? (
        <View style={styles.settingRow}>
          {leading ?? (leadingIcon ? <AppIcon name={leadingIcon} /> : null)}
          <Text style={styles.settingLabel}>{label}</Text>
          {trigger}
        </View>
      ) : (
        <>
          <Text style={appearance === 'form' ? [styles.label, styles.formLabel] : styles.label}>{label}</Text>
          {trigger}
        </>
      )}
      {visible ? (
        <SelectPopup anchor={anchor} preferredOption={preferredOption} compact={appearance === 'setting'}
          desiredHeight={Math.max(1, matches.length) * 52 + (search ? 52 : 0) + (menuAction ? 52 : 0) + 16} dismiss={close}>
          {search ? (
            <ListSearchField
              label={search.label}
              value={query}
              onChangeText={setQuery}
            />
          ) : null}
          {matches.map(option => {
            const isSelected = option.value === value;
            return (
              <Pressable
                key={option.value}
                ref={option.value === focusValue ? preferredOption : undefined}
                accessibilityRole="radio"
                accessibilityLabel={
                  option.accessibilityLabel ?? [option.label, option.description].filter(Boolean).join(', ')
                }
                accessibilityState={{ selected: isSelected, disabled: option.disabled === true }}
                disabled={option.disabled}
                onPress={() => select(option)}
                style={({ pressed }) => [
                  styles.option,
                  isSelected ? styles.selected : undefined,
                  option.disabled ? styles.disabled : undefined,
                  pressed ? styles.pressed : undefined,
                ]}
              >
                <View style={styles.copy}>
                  <Text style={[styles.value, isSelected ? styles.selectedText : undefined]}>{option.label}</Text>
                  {option.description ? (
                    <Text
                      numberOfLines={option.descriptionNumberOfLines}
                      style={[styles.description, isSelected ? styles.selectedText : undefined]}
                    >
                      {option.description}
                    </Text>
                  ) : null}
                </View>
                {isSelected ? <AppIcon name="check" size={18} color={styles.selectedText.color} /> : null}
              </Pressable>
            );
          })}
          {search && matches.length === 0 ? <Text style={styles.description}>{search.emptyLabel}</Text> : null}
          {menuAction ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={menuAction.label}
              onPress={() => {
                const latest = current.current;
                if (!open.current || generation.current !== session || latest.value !== value || latest.disabled ||
                  !latest.menuAction || (AppState.currentState != null && AppState.currentState !== 'active')) return;
                close();
                latest.menuAction.onPress();
              }}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
            >
              <View style={styles.copy}><Text style={styles.value}>{menuAction.label}</Text></View>
              <AppIcon name="chevronRight" size={16} />
            </Pressable>
          ) : null}
        </SelectPopup>
      ) : null}
    </View>
  );
}
