import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';

import { AppIcon, type AppIconName } from '../AppIcon';
import { ListSearchField } from '../ListQueryHeader';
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
}>;

/** Expands inside the existing page or sheet without opening another native modal. */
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
}: SelectFieldProps<Value>): React.JSX.Element {
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const open = useRef(false);
  const current = useRef({ value, options, onValueChange, disabled });
  current.current = { value, options, onValueChange, disabled };
  const selected = options.find(option => option.value === value);
  const visible = expanded && !disabled;
  // Identifier searches must not depend on the device's locale-specific casing rules.
  const normalizedQuery = query.trim().toLowerCase();
  const matches = options.filter(
    option =>
      !search || [option.label, option.description, option.searchText].join(' ').toLowerCase().includes(normalizedQuery),
  );
  const close = () => {
    open.current = false;
    setExpanded(false);
    setQuery('');
  };

  useEffect(() => {
    close();
  }, [disabled, value]);

  useEffect(
    () => () => {
      open.current = false;
    },
    [],
  );

  const select = (option: SelectOption<Value>) => {
    const latest = current.current;
    const available = latest.options.find(item => item.value === option.value);
    if (!open.current || latest.disabled || !available || available.disabled) return;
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
    <Pressable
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
        <View style={styles.options}>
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
        </View>
      ) : null}
    </View>
  );
}
