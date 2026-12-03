export const FRESNICA_SDK_COMPATIBILITY = Object.freeze({
  nativeSdkVersion: '0.5.1',
  nativeBindingApiVersion: 5,
  universalSdkApiVersion: 5,
  coreClientApiVersion: 5,
  adapterSourceVersion: '0.5.1',
  adapterSourceRevision: '44dd42ca58891b2d0764fe098b4f88b0a4a1006b',
  reactNativeVersion: '0.87.0',
} as const);

export const FRESNICA_ADAPTER_REQUIREMENTS = Object.freeze({
  schemaVersion: 1,
  framework: 'react-native',
  frameworkVersion: FRESNICA_SDK_COMPATIBILITY.reactNativeVersion,
  adapterSourceVersion: FRESNICA_SDK_COMPATIBILITY.adapterSourceVersion,
  fresnicaNativeSdkVersion: FRESNICA_SDK_COMPATIBILITY.nativeSdkVersion,
  nativeBindingApiVersion: FRESNICA_SDK_COMPATIBILITY.nativeBindingApiVersion,
  jsModuleName: 'FresnicaCore',
  protectedSoftwareTransactionSigningContract: 'fresnica-protected-software-transaction-signing-v1',
  protectedSorobanAuthorizationSigningContract: 'fresnica-protected-soroban-authorization-signing-v2',
} as const);

export type FresnicaAdapterManifest = {
  schemaVersion: number;
  framework: string;
  frameworkVersion: string;
  adapterSourceVersion: string;
  fresnicaNativeSdkVersion: string;
  nativeBindingApiVersion: number;
  jsModuleName: string;
  protectedSoftwareTransactionSigningContract: string;
  protectedSorobanAuthorizationSigningContract: string;
};

export type AdapterManifestValidation =
  | { ok: true }
  | {
      ok: false;
      code: 'adapter-rebuild-required';
      field: keyof typeof FRESNICA_ADAPTER_REQUIREMENTS;
    };

export function validateAdapterManifest(
  manifest: FresnicaAdapterManifest,
): AdapterManifestValidation {
  const fields = Object.keys(FRESNICA_ADAPTER_REQUIREMENTS) as Array<
    keyof typeof FRESNICA_ADAPTER_REQUIREMENTS
  >;

  for (const field of fields) {
    if (manifest[field] !== FRESNICA_ADAPTER_REQUIREMENTS[field]) {
      return { ok: false, code: 'adapter-rebuild-required', field };
    }
  }

  return { ok: true };
}
