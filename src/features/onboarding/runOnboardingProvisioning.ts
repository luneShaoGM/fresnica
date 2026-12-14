import { authorizeAccountProtection } from '../../capabilities/application-security/authorizeAccountProtection';
import {
  generateMnemonicAccount,
  importMnemonicAccount,
  importSecretAccount,
  registerWatchOnlyAccount,
  type GenerateMnemonicAccountInput,
  type ImportMnemonicAccountInput,
  type ImportSecretAccountInput,
  type MnemonicImportAddressReview,
  type ProvisionedAccount,
  type WatchOnlyAccountInput,
} from '../../capabilities/account/provisionAccount';
import type { AccountRecord } from '../../capabilities/account/types';
import type { PendingBackupFlowDependencies } from './onboardingBootstrap';
import { completeOnboarding, markGeneratedMnemonicBackupRequired, type OnboardingState } from './onboardingState';

export type OnboardingProvisioningDependencies = PendingBackupFlowDependencies & Readonly<{
  networkId: string;
  validateStellarSecretChecksum?: (secret: string) => boolean;
}>;

export type GeneratedMnemonicBackup = Readonly<{
  mnemonic: string;
  language: string;
  index: number;
}>;

export type GeneratedOnboardingResult = Readonly<{
  account: ProvisionedAccount;
  backup: GeneratedMnemonicBackup;
  state: OnboardingState;
}>;

export async function runWatchOnlyOnboarding(
  dependencies: OnboardingProvisioningDependencies,
  input: Omit<WatchOnlyAccountInput, 'networkId'>,
): Promise<Readonly<{ account: AccountRecord; state: OnboardingState }>> {
  const account = await registerWatchOnlyAccount(dependencies, {
    ...input,
    networkId: dependencies.networkId,
  });

  return {
    account,
    state: completeOnboarding('watch-only'),
  };
}

export async function runSecretImportOnboarding(
  dependencies: OnboardingProvisioningDependencies,
  input: Omit<ImportSecretAccountInput, 'networkId'> & Readonly<{ shortPassphraseRiskAccepted?: boolean }>,
): Promise<Readonly<{ account: ProvisionedAccount; state: OnboardingState }>> {
  const account = await importSecretAccount(dependencies, {
    ...input,
    networkId: dependencies.networkId,
  }, () => authorizeAccountProtection(dependencies, input.appPassphrase, input.appPassphrase, input.shortPassphraseRiskAccepted));

  return {
    account,
    state: completeOnboarding('import-secret'),
  };
}

export async function runMnemonicImportOnboarding(
  dependencies: OnboardingProvisioningDependencies,
  input: Omit<ImportMnemonicAccountInput, 'networkId'> & Readonly<{ shortPassphraseRiskAccepted?: boolean }>,
  reviewAddress?: MnemonicImportAddressReview,
): Promise<Readonly<{ account: ProvisionedAccount; state: OnboardingState }>> {
  const account = await importMnemonicAccount(
    dependencies,
    { ...input, networkId: dependencies.networkId },
    () => authorizeAccountProtection(dependencies, input.appPassphrase, input.appPassphrase, input.shortPassphraseRiskAccepted),
    reviewAddress,
  );

  return {
    account,
    state: completeOnboarding('import-mnemonic'),
  };
}

export async function runGeneratedMnemonicOnboarding(
  dependencies: OnboardingProvisioningDependencies,
  input: Omit<GenerateMnemonicAccountInput, 'networkId'> & Readonly<{ shortPassphraseRiskAccepted?: boolean }>,
): Promise<GeneratedOnboardingResult> {
  const generated = await generateMnemonicAccount(dependencies, {
    ...input,
    networkId: dependencies.networkId,
  }, () => authorizeAccountProtection(dependencies, input.appPassphrase, input.appPassphrase, input.shortPassphraseRiskAccepted));

  return {
    account: {
      account: generated.account,
      signer: generated.signer,
    },
    backup: {
      mnemonic: generated.mnemonic,
      language: generated.language,
      index: generated.index,
    },
    state: markGeneratedMnemonicBackupRequired(),
  };
}
