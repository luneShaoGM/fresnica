import React, { useEffect, useRef } from 'react';
import { AppState, ScrollView, Text, View } from 'react-native';
import { useLocalization } from '../../../locale';
import { BottomSheet, bottomSheetContentScrollStyle } from '../BottomSheet';
import { Button } from '../Button';
import { NativeButton } from '../NativeButton';
import { PassphraseInput, type PassphraseInputHandle } from '../PassphraseInput';
import { useThemedStyles } from '../../theme';
import { createStyles } from './styles';

export function PassphrasePrompt({
  visible,
  active = true,
  embedded = false,
  busy,
  description,
  verification = false,
  allowVisibilityToggle = true,
  confirmLabel,
  busyLabel,
  destructive = false,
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
  description?: string;
  verification?: boolean;
  allowVisibilityToggle?: boolean;
  confirmLabel?: string;
  busyLabel?: string;
  destructive?: boolean;
  inputRef: React.RefObject<PassphraseInputHandle | null>;
  hasValue: boolean;
  error?: string;
  expiresAtUnixMs?: number;
  onPresenceChange(value: boolean): void;
  onConfirm(): void;
  onCancel(): void;
  onExpire(): void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const cancelLabel = t('common.cancel');
  const verifyLabel = confirmLabel ?? t(verification ? 'passphrase.prompt.confirm' : 'passphrase.prompt.verify');
  const actionLabel = busy ? busyLabel ?? verifyLabel : verifyLabel;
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
  function requestCancel() {
    if (busy) return;
    inputRef.current?.clear();
    onCancel();
  }
  const label = t('accounts.add.currentPassphrase');
  const hint = t('accounts.add.currentPassphrasePlaceholder');
  const content = (
    <View style={[styles.content, !embedded && styles.standaloneContent]}>
      {description ? <Text style={styles.description}>{description}</Text> : null}
      <View style={styles.field}>
        {verification ? null : <Text style={styles.label}>{label}</Text>}
        <PassphraseInput
          ref={inputRef}
          autoFocus
          allowVisibilityToggle={allowVisibilityToggle}
          label={label}
          hint={hint}
          placeholder={hint}
          placeholderTextColor={styles.placeholder.color}
          disabled={busy}
          onPresenceChange={onPresenceChange}
          style={styles.input}
        />
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </View>
      <View style={styles.actions}>
        {!verification || embedded || destructive ? (
          <View style={styles.action}>
            <Button label={cancelLabel} disabled={busy} variant="secondary" onPress={requestCancel} />
          </View>
        ) : null}
        <View style={styles.action}>
          {destructive ? (
            <NativeButton label={actionLabel} loading={busy} disabled={busy || !hasValue} variant="danger-outline" onPress={onConfirm} />
          ) : (
            <Button label={actionLabel} loading={busy} disabled={busy || !hasValue} onPress={onConfirm} />
          )}
        </View>
      </View>
    </View>
  );
  // dApp review already owns a native sheet. Switch its contents rather
  // than opening a second native modal while the first is presented.
  if (embedded) return content;
  return (
    <BottomSheet
      visible
      variant="content"
      avoidAndroidKeyboard
      title={t('passphrase.prompt.title')}
      closeLabel={cancelLabel}
      closeDisabled={busy}
      onClose={requestCancel}
    >
      <ScrollView style={bottomSheetContentScrollStyle} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        {content}
      </ScrollView>
    </BottomSheet>
  );
}
