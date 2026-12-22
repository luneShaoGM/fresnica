import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import { SensitiveInputVisibility, useSensitiveInputVisibility } from '@ui/components/PassphraseInput/SensitiveInputVisibility';
import { styles as visibilityStyles } from '@ui/components/PassphraseInput/styles';

export type SensitiveTextInputHandle = Readonly<{
  read: () => string;
  replace: (value: string) => boolean;
  consume: () => string;
  clear: (notify?: boolean) => void;
}>;

export type SensitiveTextInputProps = Omit<TextInputProps, 'value' | 'defaultValue' | 'children' | 'onChangeText'> &
  Readonly<{ onTextChange?: (value: string) => void }>;

// S01 also needs visible/multiline inputs. Keep the same uncontrolled native
// input boundary as PassphraseInput without changing other signing consumers.
export const SensitiveTextInput = forwardRef<SensitiveTextInputHandle, SensitiveTextInputProps>(
  function SensitiveTextInput({ onTextChange, secureTextEntry, style, ...props }, ref) {
    const masked = secureTextEntry === true;
    const disabled = props.editable === false;
    const { visible, hide, toggle } = useSensitiveInputVisibility(masked, disabled);
    const input = useRef<React.ElementRef<typeof TextInput>>(null);
    const text = useRef('');
    const live = useRef(true);

    useImperativeHandle(ref, () => {
      const clear = (notify = true) => {
        if (masked) hide();
        text.current = '';
        input.current?.clear();
        if (notify) onTextChange?.('');
      };
      return {
        // Only synchronous validation may inspect this local buffer.
        read: () => text.current,
        // Keep machine-filled material in the same native field and local ref
        // as typed material, never in React state or the route.
        replace: value => {
          if (!live.current || !input.current) return false;
          if (masked) hide();
          input.current.setNativeProps({ text: value });
          text.current = value;
          onTextChange?.(value);
          return true;
        },
        consume: () => {
          const value = text.current;
          clear();
          return value;
        },
        clear,
      };
    }, [hide, masked, onTextChange]);

    useEffect(() => {
      live.current = true;
      const nativeInput = input.current;
      return () => {
        live.current = false;
        text.current = '';
        nativeInput?.clear();
      };
    }, []);

    const field = (
      <TextInput
        {...props}
        ref={input}
        secureTextEntry={masked ? !visible : secureTextEntry}
        style={masked ? [style, visibilityStyles.fieldWithToggle] : style}
        defaultValue=""
        autoComplete="off"
        importantForAutofill="no"
        textContentType="none"
        autoCorrect={false}
        spellCheck={false}
        onChangeText={value => {
          if (!live.current || props.editable === false) return;
          if (masked && value.length === 0) hide();
          text.current = value;
          onTextChange?.(value);
        }}
      />
    );
    if (!masked) return field;
    return (
      <SensitiveInputVisibility disabled={disabled} fieldLabel={props.accessibilityLabel} visible={visible} onToggle={toggle}>
        {field}
      </SensitiveInputVisibility>
    );
  },
);
