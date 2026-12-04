export const FRESNICA_SDK_COMPATIBILITY = Object.freeze({
  nativeSdkVersion: '0.4.0',
  nativeBindingApiVersion: 4,
  universalSdkApiVersion: 5,
  coreClientApiVersion: 5,
  adapterSourceVersion: '0.4.0',
  adapterSourceRevision: '5a48aa56c0119cf75175f07bc533380e014aa749',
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
  protectedSorobanAuthorizationSigningContract: 'fresnica-protected-soroban-authorization-signing-v1',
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
