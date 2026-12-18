import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, TextInput, View } from 'react-native';
import {
  recoverySigners,
  revealRecoveryMaterial,
  type RecoveryManagementDependencies,
} from '@capabilities/application-security/recoveryManagement';
import type { RevealedSigningMaterial } from '@capabilities/ports/fresnicaTypes';
import { Button } from '@ui/components';
import { SettingsSubpage } from '../../settings/SettingsSubpage';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import { isIncorrectPassphrase } from '../../featureError';
import { createStyles } from './styles';

type Clipboard = Readonly<{ copy(text: string): Promise<void>; clear(): void }>;
export function recoveryExportText(material: RevealedSigningMaterial): string {
  if (material.kind === 'secret') return material.secret;
  return [
    material.mnemonic,
    material.mnemonicPassphrase ? `Mnemonic passphrase: ${material.mnemonicPassphrase}` : '',
    material.index !== undefined ? `Derivation index: ${material.index}` : '',
    material.language ? `Language: ${material.language}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
export function RecoveryMaterialScreen({
  dependencies,
  accountId,
  accountIdentity,
  clipboard,
  active,
  onBack,
}: Readonly<{
  dependencies: RecoveryManagementDependencies;
  accountId: string;
  accountIdentity: string;
  clipboard: Clipboard;
  active: boolean;
  onBack: () => void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const input = useRef<PassphraseInputHandle>(null);
  const output = useRef<React.ElementRef<typeof TextInput>>(null);
  const plaintext = useRef('');
  const request = useRef<AbortController | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const live = useRef(active);
  live.current = active;
  const [present, setPresent] = useState(false);
  const [authorizationError, setAuthorizationError] = useState<'incorrect' | 'failed' | false>(false);
  const currentScope = useRef({ accountId, dependencies });
  currentScope.current = { accountId, dependencies };
  const pendingScope = useRef<
    | (typeof currentScope.current & {
        signerId: string;
        publicKey: string;
        envelopeJson: string | undefined;
      })
    | undefined
  >(undefined);
  const { ticket, open, clear: clearAuthorization, owns } = useReviewAuthorization(input, setPresent);
  const [status, setStatus] = useState<'idle' | 'busy' | 'visible' | 'copied' | 'error'>('idle');
  const [signerId, setSignerId] = useState<string>();
  const signers = active ? recoverySigners(dependencies.repository, accountId) : [];
  const selectedSigner = signers.find(s => s.id === signerId) ?? signers[0];
  const closePrompt = useCallback(() => {
    pendingScope.current = undefined;
    clearAuthorization();
    setAuthorizationError(false);
  }, [clearAuthorization]);
  const dismissPrompt = () => {
    if (!owns(ticket)) return;
    request.current?.abort();
    request.current = undefined;
    closePrompt();
    setStatus('idle');
  };
  const clear = useCallback(() => {
    request.current?.abort();
    request.current = undefined;
    if (timer.current) clearTimeout(timer.current);
    plaintext.current = '';
    output.current?.clear();
    closePrompt();
    clipboard.clear();
  }, [clipboard, closePrompt]);
  useEffect(() => {
    live.current = active;
    if (!active) {
      clear();
      setStatus('idle');
    }
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active') {
        clear();
        setStatus('idle');
      }
    });
    return () => {
      live.current = false;
      clear();
      subscription.remove();
    };
  }, [active, accountId, dependencies, clear]);
  const canReveal = () =>
    live.current && !request.current && (AppState.currentState == null || AppState.currentState === 'active');
  const beginReveal = () => {
    if (
      !canReveal() ||
      pendingScope.current ||
      currentScope.current.accountId !== accountId ||
      currentScope.current.dependencies !== dependencies
    )
      return;
    const target = selectedSigner;
    if (!target) return;
    // Do not leave a previous disclosure visible or copied behind the new prompt.
    clear();
    setStatus('idle');
    pendingScope.current = {
      accountId,
      dependencies,
      signerId: target.id,
      publicKey: target.publicKey,
      envelopeJson: target.envelopeJson ?? undefined,
    };
    open();
  };
  const reveal = async () => {
    if (!canReveal() || !owns(ticket)) return;
    const scope = pendingScope.current;
    if (
      !scope ||
      scope.accountId !== currentScope.current.accountId ||
      scope.dependencies !== currentScope.current.dependencies
    ) {
      closePrompt();
      return;
    }
    const owner = new AbortController();
    request.current = owner;
    const isCurrent = () =>
      live.current &&
      !owner.signal.aborted &&
      request.current === owner &&
      owns(ticket) &&
      currentScope.current.accountId === scope.accountId &&
      currentScope.current.dependencies === scope.dependencies;
    try {
      const matchesSigner = recoverySigners(scope.dependencies.repository, scope.accountId).some(
        s => s.id === scope.signerId && s.publicKey === scope.publicKey && s.envelopeJson === scope.envelopeJson,
      );
      if (!matchesSigner) {
        closePrompt();
        return;
      }
      const passphrase = input.current?.consume();
      if (!passphrase) return;
      setAuthorizationError(false);
      setStatus('busy');
      const material = await revealRecoveryMaterial(scope.dependencies, {
        accountId: scope.accountId,
        signerId: scope.signerId,
        passphrase,
        signal: owner.signal,
      });
      if (!isCurrent()) return;
      closePrompt();
      plaintext.current = recoveryExportText(material);
      output.current?.setNativeProps({ text: plaintext.current });
      setStatus('visible');
      timer.current = setTimeout(() => {
        clear();
        if (live.current) setStatus('idle');
      }, 60_000);
    } catch (caught) {
      if (isCurrent()) {
        input.current?.clear();
        setPresent(false);
        setAuthorizationError(isIncorrectPassphrase(caught) ? 'incorrect' : 'failed');
        setStatus('idle');
      }
    } finally {
      if (request.current === owner) request.current = undefined;
    }
  };
  const copy = async () => {
    if (!live.current || !plaintext.current) return;
    try {
      await clipboard.copy(plaintext.current);
      if (live.current && plaintext.current) setStatus('copied');
      else clipboard.clear();
    } catch {
      if (live.current) setStatus('error');
    }
  };
  return (
    <SettingsSubpage
      title={t('recovery.title')}
      onBack={() => {
        clear();
        onBack();
      }}
    >
      <View style={styles.content}>
        <Text style={styles.body}>{accountIdentity}</Text>
        <View style={styles.warningCard}><Text style={styles.body}>{t('recovery.warning')}</Text></View>
        {signers.length === 0 ? (
          <Text style={styles.body}>{t('recovery.unavailable')}</Text>
        ) : (
          <>
            {signers.length > 1
              ? signers.map(s => (
                  <Button
                    key={s.id}
                    label={`${s.id === selectedSigner?.id ? '✓ ' : ''}${s.publicKey}`}
                    onPress={() => {
                      clear();
                      setStatus('idle');
                      setSignerId(s.id);
                    }}
                    disabled={ticket !== undefined || status === 'busy'}
                    variant="secondary"
                  />
                ))
              : null}
            <Button
              label={t('recovery.reveal')}
              disabled={!active || ticket !== undefined || status === 'busy'}
              onPress={beginReveal}
            />
          </>
        )}
        <TextInput
          ref={output}
          accessibilityLabel={t('recovery.title')}
          defaultValue=""
          editable={false}
          multiline
          contextMenuHidden
          autoComplete="off"
          importantForAutofill="no"
          textContentType="none"
          style={styles.material}
        />
        {status === 'visible' || status === 'copied' ? (
          <Button label={t('recovery.copy')} onPress={copy} variant="secondary" />
        ) : null}
        {status === 'copied' ? (
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {t('recovery.copied')}
          </Text>
        ) : null}
        {status === 'error' ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t('recovery.error')}
          </Text>
        ) : null}
        {status === 'visible' || status === 'copied' ? (
          <Button
            label={t('recovery.hide')}
            onPress={() => {
              clear();
              setStatus('idle');
            }}
            variant="secondary"
          />
        ) : null}
      </View>
      <PassphrasePrompt
        verification
        visible={ticket !== undefined}
        active={active}
        inputRef={input}
        busy={status === 'busy'}
        hasValue={present}
        onPresenceChange={setPresent}
        onConfirm={reveal}
        onCancel={dismissPrompt}
        onExpire={dismissPrompt}
        description={t('recovery.verifyDescription')}
        error={authorizationError ? t(authorizationError === 'incorrect' ? 'passphrase.prompt.incorrect' : 'recovery.error') : undefined}
      />
    </SettingsSubpage>
  );
}
