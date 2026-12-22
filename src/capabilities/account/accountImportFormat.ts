export type ImportFormatStatus = 'empty' | 'invalid' | 'valid';

const supportedWordCounts = new Set([12, 15, 18, 21, 24]);
const supportedLanguages = new Set([
  'english',
  'chinese_simplified',
  'chinese_traditional',
  'french',
  'italian',
  'japanese',
  'korean',
  'spanish',
]);

export function checkStellarSecretFormat(
  value: string,
  validateChecksum?: (secret: string) => boolean,
): ImportFormatStatus {
  const secret = value.trim();
  if (!secret) return 'empty';
  if (!/^S[A-Z2-7]{55}$/u.test(secret) || (validateChecksum && !validateChecksum(secret))) return 'invalid';
  return 'valid';
}

export function checkMnemonicWordFormat(value: string): ImportFormatStatus {
  // The native parser still decides language, dictionary membership and BIP39 checksum.
  const words = value.normalize('NFKD').split(/\p{White_Space}+/u).filter(Boolean);
  if (!words.length) return 'empty';
  return supportedWordCounts.has(words.length) && words.every(word => /^\p{L}[\p{L}\p{M}]*$/u.test(word))
    ? 'valid'
    : 'invalid';
}

// The QR camera supplies raw, bounded text, never a deep link or a seed container.
export function readAccountImportQr(
  kind: 'mnemonic' | 'secret',
  value: string,
  validateSecretChecksum?: (secret: string) => boolean,
): string | undefined {
  if (typeof value !== 'string' || value.length > 1024) return;
  if (kind === 'secret') {
    const secret = value.trim();
    return validateSecretChecksum && checkStellarSecretFormat(secret, validateSecretChecksum) === 'valid'
      ? secret : undefined;
  }
  const mnemonic = value.normalize('NFKD').split(/\p{White_Space}+/u).filter(Boolean).join(' ');
  if (checkMnemonicWordFormat(mnemonic) === 'valid') return mnemonic;
}

export function isSupportedMnemonicImportLanguage(value: string): boolean {
  const language = value.trim();
  return language === '' || supportedLanguages.has(language);
}

export function parseAccountImportIndex(value: string): number | undefined {
  const normalized = value.trim();
  if (!/^\d+$/u.test(normalized)) return undefined;
  const index = Number(normalized);
  return Number.isSafeInteger(index) && index <= 0x7fff_ffff ? index : undefined;
}
