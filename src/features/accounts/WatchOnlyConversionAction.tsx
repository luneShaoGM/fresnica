import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text } from 'react-native';
import type { WatchOnlyConversion } from '@capabilities/account/watchOnlyConversion';
import { BottomSheet } from '@ui/components/BottomSheet';
import { ListRow } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useThemedStyles, type AppTheme } from '@ui/theme';
import { useLocalization } from '../../locale';

export function WatchOnlyConversionAction({ active, prepare, onConverted }: Readonly<{
  active: boolean;
  prepare(): WatchOnlyConversion;
  onConverted(): void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const inputRef = useRef<PassphraseInputHandle>(null);
  const operation = useRef<WatchOnlyConversion | undefined>(undefined);
  const request = useRef<AbortController | undefined>(undefined);
  const activeRef = useRef(active);
  activeRef.current = active;
  const [present, setPresent] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { ticket, open, clear, owns } = useReviewAuthorization(inputRef, setPresent);
  const retire = useCallback((reset = true) => {
    request.current?.abort();
    request.current = undefined;
    operation.current = undefined;
    if (!reset) {
      inputRef.current?.clear();
      return;
    }
    clear();
    setConfirmed(false);
    setBusy(false);
    setError(undefined);
  }, [clear]);
  useEffect(() => {
    if (!active) retire();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') retire();
    });
    return () => {
      subscription.remove();
      retire(false);
    };
  }, [active, retire]);

  const isForeground = () => activeRef.current && (AppState.currentState == null || AppState.currentState === 'active');
  const begin = () => {
    if (!isForeground() || operation.current) return;
    setError(undefined);
    try {
      operation.current = prepare();
      open();
    } catch {
      setError('accounts.convert.error');
    }
  };
  const submit = async () => {
    if (!isForeground() || !owns(ticket) || !confirmed || request.current || !operation.current) return;
    const passphrase = inputRef.current?.consume();
    if (!passphrase) return;
    const owner = new AbortController();
    request.current = owner;
    setBusy(true);
    setError(undefined);
    try {
      await operation.current({ passphrase, backupAcknowledged: confirmed, signal: owner.signal });
      if (!owner.signal.aborted && request.current === owner && isForeground()) {
        retire();
        onConverted();
      }
    } catch (failure) {
      if (!owner.signal.aborted && request.current === owner && isForeground()) {
        const code = typeof failure === 'object' && failure && 'code' in failure ? failure.code : undefined;
        const message = failure instanceof Error ? failure.message : undefined;
        setError(code === 'invalid-passcode' || message === 'invalid-passcode' ? 'accounts.convert.invalidPassphrase' :
          message === 'watch-only-conversion-pending' ? 'accounts.convert.pending' : 'accounts.convert.error');
      }
    } finally {
      if (request.current === owner) {
        request.current = undefined;
        setBusy(false);
      }
    }
  };
  const dismiss = () => retire();

  return (
    <>
      <ListRow
        appearance="settings"
        navigation
        title={t('accounts.convert.title')}
        trailing={<AppIcon name="warning" size={18} color={styles.error.color} />}
        onPress={begin}
      />
      {!ticket && error ? <Text accessibilityRole="alert" style={styles.error}>{t(error)}</Text> : null}
      <BottomSheet
        variant="content"
        title={t('accounts.convert.title')}
        visible={ticket !== undefined && active}
        closeDisabled={busy}
        onClose={dismiss}
        avoidAndroidKeyboard
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.body}>{t('accounts.convert.description')}</Text>
          <Text style={styles.body}>{t('accounts.convert.lastSignerNotice')}</Text>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmed, disabled: busy }}
            disabled={busy}
            onPress={() => setConfirmed(value => !value)}
            style={styles.backupCheck}
          >
            <Text style={styles.body}>{confirmed ? '☑ ' : '☐ '}{t('accounts.convert.backup')}</Text>
          </Pressable>
          <PassphrasePrompt
            embedded
            active={active}
            visible={ticket !== undefined}
            busy={busy}
            destructive
            confirmLabel={t('accounts.convert.title')}
            inputRef={inputRef}
            hasValue={confirmed && present}
            onPresenceChange={setPresent}
            onConfirm={submit}
            onCancel={dismiss}
            onExpire={dismiss}
            error={error ? t(error) : undefined}
          />
        </ScrollView>
      </BottomSheet>
    </>
  );
}

function createStyles(theme: AppTheme) {
  return {
    content: { padding: theme.spacing.md, gap: theme.spacing.sm },
    body: { ...theme.typography.body, color: theme.colors.textSecondary },
    error: { ...theme.typography.caption, color: theme.colors.negative, paddingHorizontal: 13, paddingBottom: 8 },
    backupCheck: { minHeight: 44, paddingVertical: theme.spacing.sm },
  };
}
