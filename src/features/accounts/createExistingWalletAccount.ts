import { mnemonicGenerationStrength, type NewMnemonicWordCount } from '@capabilities/account/newMnemonicLength';

import type {
  GeneratedMnemonicBackup,
  OnboardingProvisioningDependencies,
} from '../onboarding/runOnboardingProvisioning';
import { generateMnemonicAccount, type ProvisionedAccount } from '../../capabilities/account/provisionAccount';
import {
  authorizeExistingWalletProtection,
  type ExistingWalletSystemAuthRegistration,
} from './existingWalletProtection';

export type ExistingWalletCreateInput = Readonly<{
  appPassphrase: string;
  confirmAppPassphrase?: string;
  shortPassphraseRiskAccepted?: boolean;
  label?: string;
  wordCount?: NewMnemonicWordCount;
}>;

export type ExistingWalletCreateResult = Readonly<{
  account: ProvisionedAccount;
  backup: GeneratedMnemonicBackup;
  systemAuthRegistration: ExistingWalletSystemAuthRegistration;
}>;

export async function createExistingWalletAccount(
  dependencies: OnboardingProvisioningDependencies,
  input: ExistingWalletCreateInput,
): Promise<ExistingWalletCreateResult> {
  const generated = await generateMnemonicAccount(dependencies, {
    networkId: dependencies.networkId,
    language: 'english',
    strength: mnemonicGenerationStrength(input.wordCount),
    mnemonicPassphrase: '',
    index: 0,
    appPassphrase: input.appPassphrase,
    label: input.label,
  }, () => authorizeExistingWalletProtection(
    dependencies,
    input.appPassphrase,
    input.confirmAppPassphrase,
    input.shortPassphraseRiskAccepted,
  ));

  const systemAuthRegistration = 'not-configured' as const;

  return {
    account: { account: generated.account, signer: generated.signer },
    backup: { mnemonic: generated.mnemonic, language: generated.language, index: generated.index },
    systemAuthRegistration,
  };
}
