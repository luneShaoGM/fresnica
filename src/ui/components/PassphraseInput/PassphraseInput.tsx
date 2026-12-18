import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, TextInput, View, type StyleProp, type TextStyle } from 'react-native';
import { AppIcon } from '../AppIcon';
import { useLocalization } from '../../../locale';
import { useAppTheme } from '../../theme';

// The native secure field is uncontrolled. Only a Boolean availability signal
// enters React state. A transient validation callback may inspect the input,
// but no password is a render prop or state.
export function createTransientPassphraseBuffer() {
  let text = '';
  return {
    replace(next: string) {
      text = next;
    },
    hasValue() {
      return text.length > 0;
    },
    read(): string | undefined { return text || undefined; },
    consume(): string | undefined {
      const current = text;
      text = '';
      return current || undefined;
    },
    clear() {
      text = '';
    },
  };
}

export type PassphraseInputHandle = Readonly<{
  consume: (retainForCorrection?: true) => string | undefined;
  clear: () => void;
}>;

type Props = Readonly<{
  label: string;
  hint: string;
  placeholder?: string;
  placeholderTextColor?: TextStyle['color'];
  disabled: boolean;
  autoFocus?: boolean;
  allowVisibilityToggle?: boolean;
  style: StyleProp<TextStyle>;
  onTextChange?: (value: string) => void;
  onPresenceChange: (present: boolean) => void;
}>;

export const PassphraseInput = forwardRef<PassphraseInputHandle, Props>(function SecurePassphraseField(
  { label, hint, placeholder, placeholderTextColor, disabled, autoFocus, allowVisibilityToggle = false, style, onPresenceChange, onTextChange },
  ref,
) {
  const [visible, setVisible] = useState(false);
  const nativeInput = useRef<React.ElementRef<typeof TextInput>>(null);
  const buffer = useRef(createTransientPassphraseBuffer());

  const clear = useCallback(() => {
    setVisible(false);
    buffer.current.clear();
    nativeInput.current?.clear();
    onPresenceChange(false);
  }, [onPresenceChange]);

  useImperativeHandle(
    ref,
    () => ({
      consume(retainForCorrection) {
        setVisible(false);
        if (allowVisibilityToggle && retainForCorrection) return buffer.current.read();
        // Never retain the plaintext in a React state setter or controlled
        // TextInput value. The SDK's signWithPassphrase port must receive the
        // temporary value, but this field is cleared *before* that async call.
        const value = buffer.current.consume();
        nativeInput.current?.clear();
        onPresenceChange(false);
        return value;
      },
      clear,
    }),
    [allowVisibilityToggle, clear, onPresenceChange],
  );

  useEffect(() => {
    if (disabled) setVisible(false);
  }, [disabled]);
  useEffect(() => {
    if (!allowVisibilityToggle) return;
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') setVisible(false);
    });
    return () => listener.remove();
  }, [allowVisibilityToggle]);

  useEffect(
    () => () => {
      // Unmount/focus loss/cancel destroys the local buffer even if the user
      // never pressed the confirm slide. No React state update on unmount.
      buffer.current.clear();
      nativeInput.current?.clear();
    },
    [],
  );

  const field = (
    <TextInput
      ref={nativeInput}
      accessibilityLabel={label}
      accessibilityHint={hint}
      placeholder={placeholder}
      placeholderTextColor={placeholderTextColor}
      autoFocus={autoFocus}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="off"
      importantForAutofill="no"
      textContentType="none"
      editable={!disabled}
      secureTextEntry={!allowVisibilityToggle || !visible}
      defaultValue=""
      onChangeText={value => {
        const wasPresent = buffer.current.hasValue();
        onTextChange?.(value);
        buffer.current.replace(value);
        if (wasPresent !== buffer.current.hasValue()) onPresenceChange(!wasPresent);
      }}
      style={allowVisibilityToggle ? [style, styles.fieldWithToggle] : style}
    />
  );
  if (!allowVisibilityToggle) return field;
  return (
    <View>
      {field}
      <VisibilityToggle disabled={disabled} visible={visible} onPress={() => setVisible(value => !value)} />
    </View>
  );
});
function VisibilityToggle({ disabled, visible, onPress }: Readonly<{
  disabled: boolean;
  visible: boolean;
  onPress(): void;
}>) {
  const { t } = useLocalization();
  const theme = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t(visible ? 'passphrase.input.hide' : 'passphrase.input.show')}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.eye}>
      <AppIcon name={visible ? 'eyeOff' : 'eye'} size={18} color={theme.colors.textSecondary} />
    </Pressable>
  );
}
const styles = StyleSheet.create({
  fieldWithToggle: { paddingRight: 54 },
  eye: { position: 'absolute', top: 0, bottom: 0, right: 3, width: 44, justifyContent: 'center', alignItems: 'center' },
});
