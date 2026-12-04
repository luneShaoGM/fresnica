import type { NativeFresnicaModule } from './NativeFresnicaModule';

const REQUIRED_METHODS = [
  'parseAccount',
  'protectSecret',
  'protectMnemonic',
  'generateMnemonic',
  'deriveMnemonicSigner',
  'reprotect',
  'reveal',
  'prepareEd25519Signing',
  'applyEd25519Signature',
  'canUseSystemAuth',
  'hasSystemAuthDomain',
  'initializeSystemAuth',
  'registerSignerSystemAuth',
  'verifyProtectedSignerPassphrase',
  'hasSignerSystemAuth',
  'removeSignerSystemAuth',
  'removeSystemAuthDomain',
  'signWithSystemAuth',
  'signWithPasscode',
  'signSorobanAuthorizationXdrWithSystemAuth',
  'signSorobanAuthorizationXdrWithPasscode',
] as const satisfies ReadonlyArray<keyof NativeFresnicaModule>;

type NativeModulesLike = Record<string, unknown>;

export function loadNativeFresnicaModule(
  nativeModules: NativeModulesLike,
): NativeFresnicaModule {
  const candidate = nativeModules.FresnicaCore;

  if (candidate === null || typeof candidate !== 'object') {
    throw new Error('FresnicaCore native module is not linked');
  }

  const moduleRecord = candidate as Record<string, unknown>;

  for (const method of REQUIRED_METHODS) {
    if (typeof moduleRecord[method] !== 'function') {
      throw new Error(
        `FresnicaCore native module is incompatible: missing ${method}`,
      );
    }
  }

  return candidate as NativeFresnicaModule;
}
