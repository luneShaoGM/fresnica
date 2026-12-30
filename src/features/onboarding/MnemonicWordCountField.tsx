import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { NewMnemonicLanguage, NewMnemonicWordCount } from '@capabilities/account/newMnemonicLength';
import { AppIcon } from '@ui/components/AppIcon';
import { BottomSheet, bottomSheetContentScrollStyle } from '@ui/components/BottomSheet';
import { useThemedStyles, type AppTheme } from '@ui/theme';

import { useLocalization } from '../../locale';

type ChoiceProps<Value extends string> = Readonly<{
  value: Value;
  onValueChange: (value: Value) => void;
  disabled: boolean;
}>;

export function MnemonicWordCountField(props: ChoiceProps<NewMnemonicWordCount>) {
  const { t } = useLocalization();
  return (
    <MnemonicOptionField
      icon="hash"
      label={t('accounts.add.create.recoveryPhraseLength')}
      options={[
        { value: '24', label: t('accounts.add.create.words24') },
        { value: '12', label: t('accounts.add.create.words12') },
      ]}
      {...props}
    />
  );
}

export function MnemonicLanguageField(props: ChoiceProps<NewMnemonicLanguage>) {
  const { t } = useLocalization();
  return (
    <MnemonicOptionField
      icon="languages"
      label={t('accounts.add.create.recoveryPhraseLanguage')}
      options={[
        { value: 'english', label: 'English' },
        { value: 'chinese_simplified', label: '简体中文' },
        { value: 'chinese_traditional', label: '繁體中文' },
      ]}
      {...props}
    />
  );
}

function MnemonicOptionField<Value extends string>({
  icon, label, options, value, onValueChange, disabled,
}: ChoiceProps<Value> & Readonly<{
  icon: 'hash' | 'languages';
  label: string;
  options: readonly Readonly<{ value: Value; label: string }>[];
}>) {
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const close = () => setExpanded(false);
  const currentLabel = options.find(option => option.value === value)?.label ?? label;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${currentLabel}`}
        accessibilityState={{ disabled, expanded: expanded && !disabled }}
        disabled={disabled}
        onPress={() => setExpanded(true)}
        style={styles.trigger}
      >
        {({ pressed }) => (
          <View style={[styles.chip, pressed && styles.pressed]}>
            <AppIcon name={icon} size={14} />
            <Text style={styles.chipText}>{currentLabel}</Text>
          </View>
        )}
      </Pressable>
      <BottomSheet animateUserClose title={label} variant="content" visible={expanded && !disabled} onClose={close}>
        <ScrollView style={bottomSheetContentScrollStyle} contentContainerStyle={styles.options} keyboardShouldPersistTaps="handled">
          {expanded && !disabled ? options.map(option => {
            const selected = value === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled }}
                disabled={disabled}
                onPress={() => {
                  close();
                  if (!selected && !disabled) onValueChange(option.value);
                }}
                style={({ pressed }) => [styles.option, pressed && styles.pressed, selected && styles.selected]}
              >
                <Text style={[styles.optionText, selected && styles.selectedText]}>{option.label}</Text>
                {selected ? <AppIcon name="check" size={19} color={styles.selectedText.color} /> : null}
              </Pressable>
            );
          }) : null}
        </ScrollView>
      </BottomSheet>
    </>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    trigger: { minHeight: 44, justifyContent: 'center' },
    chip: {
      minHeight: 30, borderRadius: 8, flexDirection: 'row', alignItems: 'center',
      paddingHorizontal: 9, paddingVertical: 6, gap: 5, backgroundColor: theme.colors.separatorSubtle,
    },
    chipText: { ...theme.typography.caption, color: theme.colors.textPrimary, fontWeight: '600' },
    options: { padding: theme.spacing.md, gap: 4 },
    option: {
      minHeight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
      gap: theme.spacing.sm, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12,
    },
    optionText: { flex: 1, color: theme.colors.textPrimary, fontSize: 14 },
    selected: { backgroundColor: theme.colors.actionPrimaryDecoration },
    selectedText: { color: theme.colors.actionPrimary, fontWeight: '600' },
    pressed: { opacity: 0.72 },
  });
}
