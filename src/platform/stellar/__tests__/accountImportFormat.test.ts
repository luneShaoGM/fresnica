import { StrKey } from '@stellar/stellar-sdk';

import {
  checkMnemonicWordFormat,
  checkStellarSecretFormat,
  isSupportedMnemonicImportLanguage,
  parseAccountImportIndex,
} from '@capabilities/account/accountImportFormat';
import { validateStellarSecretChecksum } from '../validateStellarSecretChecksum';

it('accepts only canonical Stellar secret versions and checksums', () => {
  const bytes = new Uint8Array(32).fill(0);
  const secret = StrKey.encodeEd25519SecretSeed(bytes);
  const publicAddress = StrKey.encodeEd25519PublicKey(bytes);
  const wrongChecksum = secret.slice(0, -1) + (secret.endsWith('A') ? 'B' : 'A');
  expect(checkStellarSecretFormat('  ', validateStellarSecretChecksum)).toBe('empty');
  expect(checkStellarSecretFormat('  ' + secret + '\n', validateStellarSecretChecksum)).toBe('valid');
  for (const invalid of [publicAddress, wrongChecksum, secret.toLowerCase(), secret.slice(0, -1)]) {
    expect(checkStellarSecretFormat(invalid, validateStellarSecretChecksum)).toBe('invalid');
  }
});

it('accepts supported word counts with Unicode separators and rejects obvious malformed input', () => {
  for (const count of [12, 15, 18, 21, 24]) {
    expect(checkMnemonicWordFormat(Array(count).fill('éclair').join('\u3000'))).toBe('valid');
  }
  expect(checkMnemonicWordFormat(Array(12).fill('あいこくしん').join('\u3000'))).toBe('valid');
  expect(checkMnemonicWordFormat('\n\u3000')).toBe('empty');
  expect(checkMnemonicWordFormat('only two')).toBe('invalid');
  expect(checkMnemonicWordFormat(Array(13).fill('word').join(' '))).toBe('invalid');
  expect(checkMnemonicWordFormat(Array(12).fill('1.word').join(' '))).toBe('invalid');
});

it('validates the optional language and the SEP-5 account index without modifying the phrase', () => {
  expect(isSupportedMnemonicImportLanguage('')).toBe(true);
  expect(isSupportedMnemonicImportLanguage(' japanese ')).toBe(true);
  expect(isSupportedMnemonicImportLanguage('chinese_traditional')).toBe(true);
  expect(isSupportedMnemonicImportLanguage('german')).toBe(false);
  expect(parseAccountImportIndex('0')).toBe(0);
  expect(parseAccountImportIndex('2147483647')).toBe(2147483647);
  for (const invalid of ['', '-1', '1e3', '1.5', '2147483648']) expect(parseAccountImportIndex(invalid)).toBeUndefined();
});
