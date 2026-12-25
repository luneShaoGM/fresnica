import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Text, TextInput, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { AccountRecord } from '@capabilities/account/types';
import {
  recoverySigners,
  revealRecoveryMaterial,
  type RecoveryManagementDependencies,
} from '@capabilities/application-security/recoveryManagement';
import type { RevealedSigningMaterial } from '@capabilities/ports/fresnicaTypes';
import { Button } from '@ui/components';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { discreetAccountLabel } from '../../accounts/discreetAccountLabel';
import { AccountAvatar } from '../../contacts/AccountAvatar';
import { SettingsSubpage } from '../../settings/SettingsSubpage';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import { isIncorrectPassphrase } from '../../featureError';
import { createStyles } from './styles';
import { createRecoveryQrPath, RECOVERY_QR_SIZE } from './recoveryQr';

type Clipboard = Readonly<{ copy(text: string): Promise<void>; clear(): void }>;
type CaptureLease = Readonly<{
  ready: Promise<boolean>;
  canShow(): Promise<boolean>;
  release(): void;
}>;
type Disclosure = Readonly<{
  accountId: string;
  dependencies: RecoveryManagementDependencies;
  kind: RevealedSigningMaterial['kind'];
  text: string;
  details: string;
  expiresAt: number;
}>;
export function RecoveryMaterialScreen({
  dependencies,
  account,
  clipboard,
  startCaptureProtection,
  active,
  onBack,
}: Readonly<{
  dependencies: RecoveryManagementDependencies;
  account: Pick<AccountRecord, 'id' | 'address' | 'label' | 'hidden'>;
  clipboard: Clipboard;
  startCaptureProtection: (onInterrupted: () => void) => CaptureLease;
  active: boolean;
  onBack: () => void;
}>) {
  const { t, displayPreferences } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const accountId = account.id;
  const hideAddress = displayPreferences?.discreetHome === true;
  const accountName = hideAddress ? discreetAccountLabel(account) : account.label.trim();
  const input = useRef<PassphraseInputHandle>(null);
  const output = useRef<React.ElementRef<typeof TextInput>>(null);
  const detailsOutput = useRef<React.ElementRef<typeof TextInput>>(null);
  const qrOutput = useRef<Path | null>(null);
  const qrPath = useRef('');
  const disclosure = useRef<Disclosure | undefined>(undefined);
  const attachOutput = useCallback((node: React.ElementRef<typeof TextInput> | null) => {
    output.current = node;
    if (node && disclosure.current) node.setNativeProps({ text: disclosure.current.text });
  }, []);
  const attachDetails = useCallback((node: React.ElementRef<typeof TextInput> | null) => {
    detailsOutput.current = node;
    if (node && disclosure.current) node.setNativeProps({ text: disclosure.current.details });
  }, []);
  const attachQr = useCallback((node: Path | null) => {
    qrOutput.current = node;
    if (node && qrPath.current) node.setNativeProps({ d: qrPath.current });
  }, []);
  const [qrVisible, setQrVisible] = useState(false);
  const [mnemonicHeight, setMnemonicHeight] = useState<number | undefined>();
  const clearQr = useCallback(() => {
    qrPath.current = '';
    qrOutput.current?.setNativeProps({ d: 'M0 0' });
    setQrVisible(false);
  }, []);
  const capture = useRef<CaptureLease | undefined>(undefined);
  const retiredCapture = useRef<CaptureLease[]>([]);
  const [releaseEpoch, setReleaseEpoch] = useState(0);
  const retireCapture = useCallback(() => {
    const lease = capture.current;
    capture.current = undefined;
    if (lease) {
      retiredCapture.current.push(lease);
      setReleaseEpoch(value => value + 1);
    }
  }, []);
  const releaseRetired = useCallback(() => {
    for (const lease of retiredCapture.current.splice(0)) lease.release();
  }, []);
  // Release only after React has committed the cleared or removed native views.
  useEffect(releaseRetired, [releaseEpoch, releaseRetired]);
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
  const [status, setStatus] = useState<'idle' | 'busy' | 'visible' | 'copied' | 'error' | 'capture-unavailable'>(
    'idle',
  );
  const [signerId, setSignerId] = useState<string>();
  const signers = active ? recoverySigners(dependencies.repository, accountId) : [];
  const selectedSigner = signers.find(s => s.id === signerId) ?? signers[0];
  const closePrompt = useCallback(() => {
    pendingScope.current = undefined;
    clearAuthorization();
    setAuthorizationError(false);
  }, [clearAuthorization]);
  const clear = useCallback(() => {
    request.current?.abort();
    request.current = undefined;
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    disclosure.current = undefined;
    setMnemonicHeight(undefined);
    clearQr();
    output.current?.clear();
    detailsOutput.current?.clear();
    closePrompt();
    clipboard.clear();
    retireCapture();
  }, [clearQr, clipboard, closePrompt, retireCapture]);
  const dismissPrompt = () => {
    if (!owns(ticket)) return;
    clear();
    setStatus('idle');
  };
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
      releaseRetired();
      subscription.remove();
    };
  }, [active, accountId, dependencies, clear, releaseRetired]);
  const isForeground = () => AppState.currentState == null || AppState.currentState === 'active';
  const canReveal = () => live.current && !request.current && isForeground();
  const captureUnavailable = () => {
    clear();
    if (live.current) setStatus('capture-unavailable');
  };
  const beginReveal = async () => {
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
    const scope = {
      accountId,
      dependencies,
      signerId: target.id,
      publicKey: target.publicKey,
      envelopeJson: target.envelopeJson ?? undefined,
    };
    pendingScope.current = scope;
    setStatus('busy');
    const isPreparing = () =>
      canReveal() &&
      pendingScope.current === scope &&
      currentScope.current.accountId === scope.accountId &&
      currentScope.current.dependencies === scope.dependencies;
    let lease: CaptureLease | undefined;
    try {
      scope.dependencies.assertCurrent();
      lease = startCaptureProtection(() => {
        if (lease && capture.current === lease) captureUnavailable();
      });
      capture.current = lease;
      const ready = await lease.ready;
      if (!isPreparing() || capture.current !== lease) return;
      if (!ready) {
        captureUnavailable();
        return;
      }
      scope.dependencies.assertCurrent();
      // Secure the focused Activity before mounting its independent auth Dialog.
      setStatus('idle');
      open();
    } catch {
      if (isPreparing()) captureUnavailable();
    }
  };
  const reveal = async () => {
    if (!canReveal() || !owns(ticket)) return;
    const scope = pendingScope.current;
    const lease = capture.current;
    if (
      !scope ||
      !lease ||
      scope.accountId !== currentScope.current.accountId ||
      scope.dependencies !== currentScope.current.dependencies
    ) {
      clear();
      return;
    }
    const owner = new AbortController();
    request.current = owner;
    const isCurrent = () =>
      live.current &&
      isForeground() &&
      !owner.signal.aborted &&
      request.current === owner &&
      capture.current === lease &&
      pendingScope.current === scope &&
      owns(ticket) &&
      currentScope.current.accountId === scope.accountId &&
      currentScope.current.dependencies === scope.dependencies;
    try {
      const confirmSigner = () => {
        const matches = recoverySigners(scope.dependencies.repository, scope.accountId).some(
          s => s.id === scope.signerId && s.publicKey === scope.publicKey && s.envelopeJson === scope.envelopeJson,
        );
        if (!matches) {
          clear();
          setStatus('idle');
        }
        return matches;
      };
      if (!confirmSigner()) return;
      setAuthorizationError(false);
      setStatus('busy');
      const canUsePassphrase = await lease.canShow();
      if (!isCurrent()) return;
      if (!canUsePassphrase) {
        captureUnavailable();
        return;
      }
      if (!confirmSigner()) return;
      const passphrase = input.current?.consume();
      if (!passphrase) {
        setStatus('idle');
        return;
      }
      const material = await revealRecoveryMaterial(scope.dependencies, {
        accountId: scope.accountId,
        signerId: scope.signerId,
        passphrase,
        signal: owner.signal,
      });
      if (!isCurrent()) return;
      const protectedNow = await lease.canShow();
      if (!isCurrent()) return;
      if (!protectedNow) {
        captureUnavailable();
        return;
      }
      if (!confirmSigner()) return;
      closePrompt();
      const details =
        material.kind === 'mnemonic'
          ? [
              material.mnemonicPassphrase
                ? `${t('recovery.details.mnemonicPassphrase')}: ${material.mnemonicPassphrase}`
                : '',
              material.index !== undefined ? `${t('accounts.add.import.mnemonicIndex')}: ${material.index}` : '',
              material.language ? `${t('recovery.details.language')}: ${material.language}` : '',
            ]
              .filter(Boolean)
              .join('\n')
          : '';
      disclosure.current = {
        accountId: scope.accountId,
        dependencies: scope.dependencies,
        kind: material.kind,
        text: material.kind === 'mnemonic' ? material.mnemonic : material.secret,
        details,
        expiresAt: Date.now() + 60_000,
      };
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
  const getDisclosure = () => {
    const current = disclosure.current;
    if (
      !current ||
      !capture.current ||
      !live.current ||
      !isForeground() ||
      current.accountId !== currentScope.current.accountId ||
      current.dependencies !== currentScope.current.dependencies ||
      Date.now() >= current.expiresAt
    )
      return undefined;
    try {
      current.dependencies.assertCurrent();
      return current;
    } catch {
      return undefined;
    }
  };
  const checkedDisclosure = async () => {
    const current = getDisclosure();
    const lease = capture.current;
    if (!current || !lease) return undefined;
    const allowed = await lease.canShow();
    if (capture.current !== lease || getDisclosure() !== current) return undefined;
    if (!allowed) {
      clear();
      setStatus('capture-unavailable');
      return undefined;
    }
    return current;
  };
  const copy = async () => {
    const current = await checkedDisclosure();
    if (!current) return;
    try {
      await clipboard.copy(current.text);
      if (getDisclosure() === current) setStatus('copied');
      else clipboard.clear();
    } catch {
      if (getDisclosure() === current) setStatus('error');
    }
  };
  const toggleQr = async () => {
    if (qrPath.current) {
      clearQr();
      return;
    }
    const current = await checkedDisclosure();
    if (current?.kind !== 'mnemonic' || qrPath.current) return;
    try {
      qrPath.current = createRecoveryQrPath(current.text);
      setQrVisible(true);
    } catch {
      setStatus('error');
    }
  };
  const shown = getDisclosure();
  return (
    <SettingsSubpage
      title={t('recovery.title')}
      onBack={() => {
        clear();
        onBack();
      }}
    >
      <View style={styles.content}>
        <View style={styles.warningCard}>
          <AccountIdentity
            address={hideAddress ? '' : account.address}
            name={accountName || t('accounts.defaultLabel')}
            showAddress={!hideAddress}
            avatar={
              hideAddress || account.hidden ? (
                <AccountAvatarImage seed={account.address} />
              ) : (
                <AccountAvatar address={account.address} active={active} />
              )
            }
          />
        </View>
        <View style={styles.warningCard}>
          <Text style={styles.body}>{t('recovery.warning')}</Text>
          {Platform.OS === 'ios' ? <Text style={styles.body}>{t('recovery.capture.iosScreenshot')}</Text> : null}
        </View>
        {signers.length === 0 ? (
          <Text style={styles.body}>{t('recovery.unavailable')}</Text>
        ) : (
          <>
            {signers.length > 1
              ? signers.map((s, index) => (
                  <Button
                    key={s.id}
                    label={`${s.id === selectedSigner?.id ? '✓ ' : ''}${hideAddress ? t('recovery.signer', { index: index + 1 }) : s.publicKey}`}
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
            {!shown ? (
              <Button
                label={t('recovery.reveal')}
                disabled={!active || ticket !== undefined || status === 'busy'}
                onPress={beginReveal}
              />
            ) : null}
          </>
        )}
        {shown ? (
          <>
            <TextInput
              ref={attachOutput}
              accessibilityLabel={t(shown.kind === 'mnemonic' ? 'recovery.phrase' : 'recovery.title')}
              defaultValue=""
              editable={false}
              multiline
              scrollEnabled={shown.kind !== 'mnemonic'}
              contextMenuHidden
              autoComplete="off"
              importantForAutofill="no"
              textContentType="none"
              onContentSizeChange={
                shown.kind === 'mnemonic'
                  ? ({ nativeEvent: { contentSize: { height } } }) => {
                      // Only layout dimensions enter React state, never the recovery words.
                      if (disclosure.current === shown && Number.isFinite(height) && height > 0) {
                        setMnemonicHeight(Math.max(48, Math.ceil(height) + 2));
                      }
                    }
                  : undefined
              }
              style={[
                styles.material,
                shown.kind === 'mnemonic' && styles.mnemonicMaterial,
                shown.kind === 'mnemonic' && mnemonicHeight !== undefined && { minHeight: mnemonicHeight },
              ]}
            />
            <Button
              label={t(shown.kind === 'mnemonic' ? 'recovery.copyPhrase' : 'recovery.copy')}
              onPress={copy}
              variant="secondary"
            />
            {shown.kind === 'mnemonic' ? (
              <Button
                label={t(qrVisible ? 'recovery.qr.hide' : 'recovery.qr.show')}
                onPress={toggleQr}
                variant="secondary"
              />
            ) : null}
            {qrVisible ? (
              <View style={styles.qrBlock}>
                <Text style={styles.body}>{t('recovery.qr.warning')}</Text>
                <View
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel={t('recovery.qr.label')}
                  style={styles.qr}
                >
                  <Svg width="100%" height="100%" viewBox={`0 0 ${RECOVERY_QR_SIZE} ${RECOVERY_QR_SIZE}`}>
                    <Rect width={RECOVERY_QR_SIZE} height={RECOVERY_QR_SIZE} fill="white" />
                    {/* The reversible graphics data never enters React props or state. */}
                    <Path ref={attachQr} d="M0 0" fill="black" />
                  </Svg>
                </View>
              </View>
            ) : null}
            {shown.details ? (
              <View style={styles.field}>
                <Text style={styles.label}>{t('recovery.details')}</Text>
                <TextInput
                  ref={attachDetails}
                  accessibilityLabel={t('recovery.details')}
                  defaultValue=""
                  editable={false}
                  multiline
                  contextMenuHidden
                  autoComplete="off"
                  importantForAutofill="no"
                  textContentType="none"
                  style={styles.materialDetails}
                />
              </View>
            ) : null}
          </>
        ) : null}
        {status === 'copied' ? (
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {t('recovery.copied')}
          </Text>
        ) : null}
        {status === 'error' || status === 'capture-unavailable' ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t(status === 'capture-unavailable' ? 'recovery.capture.unavailable' : 'recovery.error')}
          </Text>
        ) : null}
        {shown ? (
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
        error={
          authorizationError
            ? t(authorizationError === 'incorrect' ? 'passphrase.prompt.incorrect' : 'recovery.error')
            : undefined
        }
      />
    </SettingsSubpage>
  );
}
