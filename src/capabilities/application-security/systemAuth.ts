import type { AccountSignerRepository } from '../account/AccountSignerRepository';
import { isPendingMnemonicSigner } from '../account/pendingMnemonicDraft';
import type { SignerRecord } from '../signer/types';
import type { FresnicaSdkPort } from '../ports/FresnicaSdkPort';
import type { WalletProtectionUpdateGate } from './wholeTransactionProtectionGate';

export type ApplicationSecurityDependencies = Readonly<{
  sdk: FresnicaSdkPort;
  repository: AccountSignerRepository;
  wholeTransactionProtection?: WalletProtectionUpdateGate;
}>;

export type SystemAuthStatus = Readonly<{
  available: boolean;
  domainInitialized: boolean;
  protectedSignerCount: number;
  enrolledSignerCount: number;
}>;

export type EnableSystemAuthResult = Readonly<{
  status: SystemAuthStatus;
  failedSignerPublicKeys: readonly string[];
}>;

export async function getSystemAuthStatus(dependencies: ApplicationSecurityDependencies): Promise<SystemAuthStatus> {
  const protectedSigners = protectedSoftwareSigners(dependencies.repository.listSigners());
  const available = await dependencies.sdk.canUseSystemAuth();
  const domainInitialized = await dependencies.sdk.hasSystemAuthDomain();

  if (!domainInitialized || protectedSigners.length === 0) {
    return {
      available,
      domainInitialized,
      protectedSignerCount: protectedSigners.length,
      enrolledSignerCount: 0,
    };
  }

  const enrollment = await Promise.all(
    protectedSigners.map(signer => dependencies.sdk.hasSignerSystemAuth(signer.envelopeJson!, signer.publicKey)),
  );

  return {
    available,
    domainInitialized,
    protectedSignerCount: protectedSigners.length,
    enrolledSignerCount: enrollment.filter(Boolean).length,
  };
}

type EnableSystemAuthInput = Readonly<{ appPassphrase: string; reason: string }>;

export function enableSystemAuth(
  dependencies: ApplicationSecurityDependencies,
  input: EnableSystemAuthInput,
): Promise<EnableSystemAuthResult> {
  const work = () => enrollSystemAuth(dependencies, input);
  return dependencies.wholeTransactionProtection ? dependencies.wholeTransactionProtection.runExclusive(work) : work();
}

async function enrollSystemAuth(
  dependencies: ApplicationSecurityDependencies,
  input: EnableSystemAuthInput,
): Promise<EnableSystemAuthResult> {
  const protectedSigners = protectedSoftwareSigners(dependencies.repository.listSigners());
  if (protectedSigners.length === 0) {
    throw new Error('protected-signer-required');
  }

  if (!(await dependencies.sdk.canUseSystemAuth())) {
    throw new Error('system-auth-unavailable');
  }

  const domainAlreadyInitialized = await dependencies.sdk.hasSystemAuthDomain();
  if (!domainAlreadyInitialized) {
    await dependencies.sdk.initializeSystemAuth(input.reason);
  }

  const failedSignerPublicKeys: string[] = [];
  let firstRegistrationError: unknown;

  for (const signer of protectedSigners) {
    try {
      await dependencies.sdk.registerSignerSystemAuth({
        envelopeJson: signer.envelopeJson!,
        appPassphrase: input.appPassphrase,
        expectedSignerPublicKey: signer.publicKey,
      });
    } catch (error) {
      failedSignerPublicKeys.push(signer.publicKey);
      if (firstRegistrationError === undefined) {
        firstRegistrationError = error;
      }
    }
  }

  if (failedSignerPublicKeys.length === protectedSigners.length) {
    if (!domainAlreadyInitialized) {
      await dependencies.sdk.removeSystemAuthDomain();
    }
    throw firstRegistrationError ?? new Error('system-auth-registration-failed');
  }

  return {
    status: await getSystemAuthStatus(dependencies),
    failedSignerPublicKeys,
  };
}

export function disableSystemAuth(dependencies: ApplicationSecurityDependencies): Promise<SystemAuthStatus> {
  const work = async () => {
    if (await dependencies.sdk.hasSystemAuthDomain()) {
      await dependencies.sdk.removeSystemAuthDomain();
    }
    return getSystemAuthStatus(dependencies);
  };
  return dependencies.wholeTransactionProtection ? dependencies.wholeTransactionProtection.runExclusive(work) : work();
}

function protectedSoftwareSigners(signers: readonly SignerRecord[]): SignerRecord[] {
  return signers.filter(signer =>
    signer.kind === 'protected-software' && Boolean(signer.envelopeJson) && !isPendingMnemonicSigner(signer),
  );
}
