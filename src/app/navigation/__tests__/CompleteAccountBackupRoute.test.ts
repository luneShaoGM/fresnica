import type React from 'react';

import { PendingMnemonicBackupScreen } from '@features/onboarding/PendingMnemonicBackupScreen';
import { InMemoryAccountSignerRepository } from '../../../platform/persistence/memory/InMemoryAccountSignerRepository';
import type { FresnicaSdkPort } from '@capabilities/ports/FresnicaSdkPort';
import type { AccountRecord } from '@capabilities/account/types';
import { CompleteAccountBackupRoute } from '../CompleteAccountBackupRoute';

jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn(), useIsFocused: jest.fn() }));

function fixture({ deferred = false } = {}) {
  const now = new Date('2026-12-11');
  const repository = new InMemoryAccountSignerRepository();
  const account: AccountRecord = {
    id: 'draft', networkId: 'stellar-testnet', identityKind: 'classic', address: 'GDRAFT',
    label: 'Draft', sortOrder: 0, hidden: false, createdAt: now, updatedAt: now,
  };
  const legacy = { accountId: account.id, signerId: 'draft-signer', signerPublicKey: account.address };
  repository.createAccountWithSigner({
    account,
    signer: {
      id: legacy.signerId, kind: 'protected-software', recoveryKind: 'mnemonic', publicKey: account.address,
      envelopeJson: 'fixture', backupState: deferred ? 'deferred' : 'pending', createdAt: now, updatedAt: now,
    },
    attachedAt: now,
  });
  const navigation = { goBack: jest.fn(), isFocused: jest.fn().mockReturnValue(true) };
  const onAccountsChanged = jest.fn();
  const props: React.ComponentProps<typeof CompleteAccountBackupRoute> = {
    accountId: account.id,
    expectedLegacy: legacy,
    dependencies: { repository, sdk: {} as FresnicaSdkPort, createId: () => 'unused', now: () => now },
    navigation,
    onAccountsChanged,
  };
  return { props, legacy, navigation, onAccountsChanged };
}

it.each(['missing', 'wrong-signer'] as const)(
  'does not expose backup for a %s saved draft',
  reason => {
    const f = fixture();
    const page = CompleteAccountBackupRoute({
      ...f.props,
      ...(reason === 'missing' ? { accountId: 'another' } : {}),
      ...(reason === 'wrong-signer' ? { expectedLegacy: { ...f.legacy, signerId: 'wrong' } } : {}),
    });
    expect(page.type).not.toBe(PendingMnemonicBackupScreen);
    expect(f.navigation.goBack).not.toHaveBeenCalled();
  },
);

it('offers only completion from Settings, including reopened deferred accounts', () => {
  const legacy = fixture();
  const complete = CompleteAccountBackupRoute(legacy.props);
  expect(complete.type).toBe(PendingMnemonicBackupScreen);
  expect(complete.props.onDiscarded).toBeUndefined();
  complete.props.onComplete();
  expect(legacy.navigation.goBack).toHaveBeenCalledTimes(1);
  expect(legacy.onAccountsChanged).toHaveBeenCalledTimes(1);

  const deferred = fixture({ deferred: true });
  const reopened = CompleteAccountBackupRoute({
    ...deferred.props, expectedLegacy: undefined,
  });
  expect(reopened.type).toBe(PendingMnemonicBackupScreen);
  expect(reopened.props.promptOnEntry).toBe(true);
  expect(reopened.props.signerId).toBe(deferred.legacy.signerId);
  expect(reopened.props.onDiscarded).toBeUndefined();
});
