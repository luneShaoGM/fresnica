import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { TextInput, type StyleProp, type TextStyle } from 'react-native';
import { styles } from './styles';
import { SensitiveInputVisibility, useSensitiveInputVisibility } from './SensitiveInputVisibility';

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
  const { visible, hide, toggle } = useSensitiveInputVisibility(allowVisibilityToggle, disabled);
  const nativeInput = useRef<React.ElementRef<typeof TextInput>>(null);
  const buffer = useRef(createTransientPassphraseBuffer());

  const clear = useCallback(() => {
    hide();
    buffer.current.clear();
    nativeInput.current?.clear();
    onPresenceChange(false);
  }, [hide, onPresenceChange]);

  useImperativeHandle(
    ref,
    () => ({
      consume(retainForCorrection) {
        hide();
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
    [allowVisibilityToggle, clear, hide, onPresenceChange],
  );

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
      spellCheck={false}
      autoComplete="off"
      importantForAutofill="no"
      textContentType="none"
      editable={!disabled}
      secureTextEntry={!allowVisibilityToggle || !visible}
      defaultValue=""
      onChangeText={value => {
        if (allowVisibilityToggle && value.length === 0) hide();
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
    <SensitiveInputVisibility disabled={disabled} visible={visible} onToggle={toggle}>
      {field}
    </SensitiveInputVisibility>
  );
});
