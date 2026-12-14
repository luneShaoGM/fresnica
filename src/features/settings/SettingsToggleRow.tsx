import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppSwitchIndicator } from '@ui/components/AppSwitch';
import { useThemedStyles, type AppTheme } from '@ui/theme';

type Props = Readonly<{
  title: string; subtitle?: string; value: boolean; onValueChange(value: boolean): void;
  disabled: boolean; last?: boolean; disclosure?: boolean;
}>;

// Only the row handles presses and is announced as a switch.
export function SettingsToggleRow({ title, subtitle, value, onValueChange, disabled, last, disclosure }: Props) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="switch" accessibilityLabel={disclosure && subtitle ? `${title}. ${subtitle}` : title}
      accessibilityHint={disclosure ? undefined : subtitle}
      accessibilityState={{ checked: value, disabled }} disabled={disabled} onPress={disabled ? undefined : () => onValueChange(!value)}
      style={[styles.row, disclosure && styles.disclosureRow, last && styles.last]}
    >
      {({ pressed }) => (
        <>
          <View style={styles.copy}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={[styles.subtitle, disclosure && styles.disclosureText]}>{subtitle}</Text> : null}
          </View>
          <AppSwitchIndicator value={value} pressed={pressed} disabled={disabled} />
        </>
      )}
    </Pressable>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.separatorSubtle },
    disclosureRow: { alignItems: 'flex-start', paddingVertical: 12 },
    last: { borderBottomWidth: 0 },
    copy: { flex: 1, minWidth: 0, gap: 4 },
    title: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: theme.colors.textPrimary },
    subtitle: { fontSize: 12, lineHeight: 17, color: theme.colors.textSecondary },
    disclosureText: { lineHeight: 19 },
  });
}
