import React, { useEffect, useRef } from 'react';
import { AppState, Text, View } from 'react-native';
import { AppModal } from '../AppModal';
import { Button } from '../Button';
import { PassphraseInput, type PassphraseInputHandle } from '../PassphraseInput';
import { useThemedStyles } from '../../theme';
import { createStyles } from './styles';

export function PassphrasePrompt({
  visible,
  active = true,
  embedded = false,
  busy,
  title,
  label,
  hint,
  confirmLabel,
  busyLabel = confirmLabel,
  cancelLabel,
  inputRef,
  hasValue,
  error,
  expiresAtUnixMs,
  onPresenceChange,
  onConfirm,
  onCancel,
  onExpire,
}: Readonly<{
  visible: boolean;
  active?: boolean;
  embedded?: boolean;
  busy: boolean;
  title: string;
  label: string;
  hint: string;
  confirmLabel: string;
  busyLabel?: string;
  cancelLabel: string;
  inputRef: React.RefObject<PassphraseInputHandle | null>;
  hasValue: boolean;
  error?: string;
  expiresAtUnixMs?: number;
  onPresenceChange(value: boolean): void;
  onConfirm(): void;
  onCancel(): void;
  onExpire(): void;
}>) {
  const styles = useThemedStyles(createStyles);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  const expire = useRef(onExpire);
  expire.current = onExpire;
  useEffect(() => {
    if (!visible) return;
    const field = inputRef.current;
    const close = () => {
      inputRef.current?.clear();
      cancel.current();
    };
    if (!active || (AppState.currentState != null && AppState.currentState !== 'active')) {
      close();
      return;
    }
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') close();
    });
    const timer =
      expiresAtUnixMs === undefined
        ? undefined
        : setTimeout(
            () => {
              inputRef.current?.clear();
              expire.current();
            },
            Math.max(0, expiresAtUnixMs - Date.now()),
          );
    return () => {
      subscription.remove();
      clearTimeout(timer);
      field?.clear();
    };
  }, [active, visible, inputRef, expiresAtUnixMs]);
  if (!visible || !active) return null;
  const content = (
    <View style={styles.content}>
      {embedded ? (
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      ) : null}
      <PassphraseInput
        ref={inputRef}
        autoFocus
        label={label}
        hint={hint}
        disabled={busy}
        onPresenceChange={onPresenceChange}
        style={styles.input}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button label={busy ? busyLabel : confirmLabel} loading={busy} disabled={busy || !hasValue} onPress={onConfirm} />
      <Button label={cancelLabel} disabled={busy} variant="secondary" onPress={onCancel} />
    </View>
  );
  // dApp review already owns a native sheet. Switch its contents rather
  // than opening a second native modal while the first is presented.
  if (embedded) return content;
  return (
    <AppModal
      visible
      scrollable
      title={title}
      closeLabel={cancelLabel}
      onRequestClose={() => {
        if (!busy) onCancel();
      }}
    >
      {content}
    </AppModal>
  );
}
