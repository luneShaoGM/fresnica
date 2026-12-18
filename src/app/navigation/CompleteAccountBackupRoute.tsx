import React from 'react';

import {
  findDeferredMnemonicBackup,
  findPendingMnemonicDraft,
  type PendingMnemonicDraft,
} from '@capabilities/account/pendingMnemonicDraft';
import { PendingMnemonicBackupScreen } from '@features/onboarding/PendingMnemonicBackupScreen';
import type { PendingBackupFlowDependencies } from '@features/onboarding/onboardingBootstrap';
import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import { useLocalization } from '../../locale';

type Props = Readonly<{
  accountId: string;
  expectedLegacy?: PendingMnemonicDraft;
  dependencies: PendingBackupFlowDependencies;
  navigation: Readonly<{ goBack: () => void; isFocused: () => boolean }>;
  onAccountsChanged: () => void;
}>;

export function CompleteAccountBackupRoute({
  accountId,
  expectedLegacy,
  dependencies,
  navigation,
  onAccountsChanged,
}: Props) {
  const { t } = useLocalization();
  const { repository } = dependencies;
  const account = repository.getAccount(accountId);
  const pending = account && expectedLegacy?.accountId === accountId
    ? findPendingMnemonicDraft(repository)
    : undefined;
  const legacy = pending && pending.accountId === accountId &&
    pending.signerId === expectedLegacy?.signerId &&
    pending.signerPublicKey === expectedLegacy?.signerPublicKey && pending.signerPublicKey === account?.address
    ? pending
    : undefined;
  const deferred = account ? findDeferredMnemonicBackup(repository, account) : undefined;
  const current = legacy ?? deferred;
  if (!current) {
    return (
      <Screen scrollable={false} contentInset="none">
        <CenteredPageHeader
          title={t('onboarding.finishBackup')}
          backLabel={t('common.back')}
          onBack={() => navigation.goBack()}
          compact
        />
      </Screen>
    );
  }
  const finish = () => {
    if (navigation.isFocused()) navigation.goBack();
    onAccountsChanged();
  };
  return (
    <PendingMnemonicBackupScreen
      key={current.signerId}
      appearance="account"
      promptOnEntry
      dependencies={dependencies}
      draft={legacy}
      signerId={current.signerId}
      onBack={() => { if (navigation.isFocused()) navigation.goBack(); }}
      onComplete={finish}
    />
  );
}
