import React, { useRef, useState } from 'react';
import { View } from 'react-native';

import { AppModal } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useThemedStyles } from '@ui/theme';
import type { PendingMnemonicDraft } from '@capabilities/account/pendingMnemonicDraft';

import { useLocalization } from '../../locale';
import { createAccountBackupStyles } from './accountBackupStyles';
import { discardPendingMnemonicDraft, type PendingBackupFlowDependencies } from './onboardingBootstrap';
import { useSensitiveFlowLifetime } from './useSensitiveFlowLifetime';

export function PendingMnemonicDraftExit({
  dependencies,
  draft,
  disabled,
  optionsVisible,
  onCloseOptions,
  onDiscarded,
}: Readonly<{
  dependencies: PendingBackupFlowDependencies;
  draft: PendingMnemonicDraft;
  disabled: boolean;
  optionsVisible: boolean;
  onCloseOptions: () => void;
  onDiscarded?: () => void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createAccountBackupStyles);
  const input = useRef<PassphraseInputHandle>(null);
  const [confirming, setConfirming] = useState(false);
  const [present, setPresent] = useState(false);
  const [failure, setFailure] = useState<'passphrase' | 'unable'>();
  const scope = JSON.stringify([draft.accountId, draft.signerId, draft.signerPublicKey]);
  const lifetime = useSensitiveFlowLifetime(updateUi => {
    input.current?.clear();
    if (updateUi) {
      setConfirming(false);
      setPresent(false);
      setFailure(undefined);
    }
  }, () => undefined, dependencies, scope);
  const busy = disabled || lifetime.busy;
  const readInactive = dependencies.readInactivePendingMnemonicDraft;

  function close() {
    if (busy) return;
    lifetime.retire();
    onCloseOptions();
  }

  async function discard() {
    if (!confirming || !present || !readInactive || !onDiscarded || disabled) return;
    const owner = lifetime.begin();
    if (!owner) return;
    const passphrase = input.current?.consume() ?? '';
    setFailure(undefined);
    try {
      if (!passphrase) return;
      await discardPendingMnemonicDraft(dependencies, draft, passphrase, readInactive, () => lifetime.isCurrent(owner));
      if (lifetime.isCurrent(owner)) onDiscarded();
    } catch (error) {
      if (lifetime.isCurrent(owner)) {
        setFailure(error instanceof Error && /^(invalid-passcode|invalid-passphrase)$/.test(error.message) ? 'passphrase' : 'unable');
      }
    } finally {
      lifetime.finish(owner);
    }
  }

  if (!readInactive || !onDiscarded || (!optionsVisible && !confirming)) return null;
  if (confirming) {
    return (
      <PassphrasePrompt
        visible
        destructive
        busy={busy}
        description={t('accounts.backup.abandonWarning')}
        confirmLabel={t('accounts.backup.abandon')}
        inputRef={input}
        hasValue={present}
        error={failure ? t(failure === 'passphrase' ? 'accounts.backup.abandonPassphrase' : 'accounts.backup.abandonBlocked') : undefined}
        onPresenceChange={setPresent}
        onConfirm={discard}
        onCancel={close}
        onExpire={close}
      />
    );
  }
  return (
    <AppModal
      visible
      scrollable
      title={t('accounts.backup.exitTitle')}
      description={t('accounts.backup.exitWarning')}
      closeLabel={t('common.cancel')}
      onRequestClose={close}
    >
      <View style={styles.exitForm}>
        <NativeButton label={t('accounts.backup.abandon')} variant="danger-outline" disabled={busy}
          onPress={() => { if (!busy && lifetime.active()) setConfirming(true); }} />
        <NativeButton label={t('common.cancel')} variant="quiet" disabled={busy} onPress={close} />
      </View>
    </AppModal>
  );
}
