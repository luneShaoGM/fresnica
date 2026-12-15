import { StrKey } from '@stellar/stellar-sdk';

export function validateStellarSecretChecksum(value: string): boolean {
  return StrKey.isValidEd25519SecretSeed(value);
}
