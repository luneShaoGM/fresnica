import {
  FRESNICA_ADAPTER_REQUIREMENTS,
  FRESNICA_SDK_COMPATIBILITY,
  validateAdapterManifest,
} from '../compatibility';

describe('Fresnica adapter compatibility', () => {
  const validManifest = {
    schemaVersion: 1,
    framework: 'react-native',
    frameworkVersion: '0.87.0',
    adapterSourceVersion: '0.4.0',
    fresnicaNativeSdkVersion: '0.4.0',
    nativeBindingApiVersion: 4,
    jsModuleName: 'FresnicaCore',
    protectedSoftwareTransactionSigningContract: 'fresnica-protected-software-transaction-signing-v1',
    protectedSorobanAuthorizationSigningContract: 'fresnica-protected-soroban-authorization-signing-v1',
  } as const;

  it('records every separately versioned Mobile consumer contract', () => {
    expect(FRESNICA_SDK_COMPATIBILITY).toEqual({
      nativeSdkVersion: '0.4.0',
      nativeBindingApiVersion: 4,
      universalSdkApiVersion: 5,
      coreClientApiVersion: 5,
      adapterSourceVersion: '0.4.0',
      adapterSourceRevision: '5a48aa56c0119cf75175f07bc533380e014aa749',
      reactNativeVersion: '0.87.0',
    });
    expect(Object.isFrozen(FRESNICA_SDK_COMPATIBILITY)).toBe(true);
  });

  it('pins the exact first-integration adapter manifest contract', () => {
    expect(FRESNICA_ADAPTER_REQUIREMENTS).toEqual(validManifest);
    expect(Object.isFrozen(FRESNICA_ADAPTER_REQUIREMENTS)).toBe(true);
  });

  it('accepts the exact generated adapter manifest contract', () => {
    expect(validateAdapterManifest(validManifest)).toEqual({ ok: true });
  });

  it.each([
    ['frameworkVersion', '0.88.0'],
    ['adapterSourceVersion', '0.2.0'],
    ['fresnicaNativeSdkVersion', '0.2.0'],
    ['nativeBindingApiVersion', 2],
    ['jsModuleName', 'OtherModule'],
    ['protectedSoftwareTransactionSigningContract', 'unknown'],
    ['protectedSorobanAuthorizationSigningContract', 'unknown'],
  ] as const)('rejects a %s mismatch', (field, value) => {
    const result = validateAdapterManifest({
      ...validManifest,
      [field]: value,
    });

    expect(result).toEqual({
      ok: false,
      code: 'adapter-rebuild-required',
      field,
    });
  });
});
