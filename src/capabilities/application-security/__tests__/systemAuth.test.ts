import type { FresnicaSdkPort } from '../../ports/FresnicaSdkPort';
import { InMemoryAccountSignerRepository } from '../../../platform/persistence/memory/InMemoryAccountSignerRepository';
import type { SignerRecord } from '../../signer/types';
import { disableSystemAuth, enableSystemAuth, getSystemAuthStatus } from '../systemAuth';

const now = new Date('2026-08-31T00:00:00.000Z');

function protectedSigner(id: string): SignerRecord {
  return {
    id,
    publicKey: `G${id}`,
    kind: 'protected-software',
    envelopeJson: `{${id}-envelope}`,
    createdAt: now,
    updatedAt: now,
  };
}

function createDependencies(input?: {
  available?: boolean;
  domainInitialized?: boolean;
  enrolled?: readonly (readonly [string, string])[];
  registrationFailures?: readonly string[];
}) {
  const repository = new InMemoryAccountSignerRepository();
  const enrolled = new Map(input?.enrolled ?? []);
  let domainInitialized = input?.domainInitialized ?? false;
  const registrationFailures = new Set(input?.registrationFailures ?? []);

  const sdk = {
    canUseSystemAuth: jest.fn().mockResolvedValue(input?.available ?? true),
    hasSystemAuthDomain: jest.fn(async () => domainInitialized),
    initializeSystemAuth: jest.fn(async () => {
      domainInitialized = true;
      return true;
    }),
    hasSignerSystemAuth: jest.fn(async (envelopeJson: string, publicKey: string) => enrolled.get(publicKey) === envelopeJson),
    registerSignerSystemAuth: jest.fn(async ({ expectedSignerPublicKey, envelopeJson }: { expectedSignerPublicKey: string; envelopeJson: string }) => {
      if (registrationFailures.has(expectedSignerPublicKey)) {
        throw new Error('invalid-passphrase');
      }
      enrolled.set(expectedSignerPublicKey, envelopeJson);
      return true;
    }),
    removeSystemAuthDomain: jest.fn(async () => {
      domainInitialized = false;
      enrolled.clear();
      return true;
    }),
  } as unknown as jest.Mocked<FresnicaSdkPort>;

  return { repository, sdk, dependencies: { repository, sdk } };
}

describe('application System Auth', () => {
  it('reports device/domain/signer enrollment status', async () => {
    const { repository, dependencies } = createDependencies({
      domainInitialized: true,
      enrolled: [['Gsigner-a', '{signer-a-envelope}']],
    });
    repository.createSigner(protectedSigner('signer-a'));
    repository.createSigner(protectedSigner('signer-b'));

    await expect(getSystemAuthStatus(dependencies)).resolves.toEqual({
      available: true,
      domainInitialized: true,
      protectedSignerCount: 2,
      enrolledSignerCount: 1,
    });
  });

  it('does not count a stale or legacy registration for the same signer key', async () => {
    const { repository, sdk, dependencies } = createDependencies({
      domainInitialized: true,
      enrolled: [['Gsigner-a', '{previous-envelope}']],
    });
    const signer = protectedSigner('signer-a');
    repository.createSigner(signer);
    await expect(getSystemAuthStatus(dependencies)).resolves.toMatchObject({ enrolledSignerCount: 0 });
    expect(sdk.hasSignerSystemAuth).toHaveBeenCalledWith(signer.envelopeJson, signer.publicKey);
    expect(sdk.registerSignerSystemAuth).not.toHaveBeenCalled();
  });

  it('initializes the device domain once and registers every protected signer', async () => {
    const { repository, sdk, dependencies } = createDependencies();
    repository.createSigner(protectedSigner('signer-a'));
    repository.createSigner(protectedSigner('signer-b'));

    const result = await enableSystemAuth(dependencies, {
      appPassphrase: 'a strong app passphrase',
      reason: 'Enable Fresnica System Auth',
    });

    expect(sdk.initializeSystemAuth).toHaveBeenCalledTimes(1);
    expect(sdk.registerSignerSystemAuth).toHaveBeenCalledTimes(2);
    expect(result.failedSignerPublicKeys).toEqual([]);
    expect(result.status.enrolledSignerCount).toBe(2);
  });

  it('does not enroll pending recovery drafts in the native domain', async () => {
    const { repository, sdk, dependencies } = createDependencies();
    repository.createSigner(protectedSigner('usable'));
    repository.createSigner({ ...protectedSigner('draft'), recoveryKind: 'mnemonic', backupState: 'pending' });
    await enableSystemAuth(dependencies, { appPassphrase: 'current App Passphrase', reason: 'Settings' });
    expect(sdk.registerSignerSystemAuth).toHaveBeenCalledTimes(1);
    expect(sdk.registerSignerSystemAuth).toHaveBeenCalledWith(expect.objectContaining({ expectedSignerPublicKey: 'Gusable' }));
  });

  it('removes a newly initialized empty domain and surfaces the registration error', async () => {
    const { repository, sdk, dependencies } = createDependencies({
      registrationFailures: ['Gsigner-a', 'Gsigner-b'],
    });
    repository.createSigner(protectedSigner('signer-a'));
    repository.createSigner(protectedSigner('signer-b'));

    await expect(
      enableSystemAuth(dependencies, {
        appPassphrase: 'wrong app passphrase',
        reason: 'Enable Fresnica System Auth',
      }),
    ).rejects.toThrow('invalid-passphrase');

    expect(sdk.removeSystemAuthDomain).toHaveBeenCalledTimes(1);
  });

  it('keeps partial registration failures visible and retryable', async () => {
    const { repository, dependencies } = createDependencies({
      domainInitialized: true,
      registrationFailures: ['Gsigner-b'],
    });
    repository.createSigner(protectedSigner('signer-a'));
    repository.createSigner(protectedSigner('signer-b'));

    const result = await enableSystemAuth(dependencies, {
      appPassphrase: 'a strong app passphrase',
      reason: 'Enable Fresnica System Auth',
    });

    expect(result.failedSignerPublicKeys).toEqual(['Gsigner-b']);
    expect(result.status.enrolledSignerCount).toBe(1);
  });

  it('fails closed when System Auth is unavailable', async () => {
    const { repository, sdk, dependencies } = createDependencies({ available: false });
    repository.createSigner(protectedSigner('signer-a'));

    await expect(
      enableSystemAuth(dependencies, {
        appPassphrase: 'a strong app passphrase',
        reason: 'Enable Fresnica System Auth',
      }),
    ).rejects.toThrow('system-auth-unavailable');
    expect(sdk.initializeSystemAuth).not.toHaveBeenCalled();
  });

  it('removes the whole device domain when disabled', async () => {
    const { repository, sdk, dependencies } = createDependencies({
      domainInitialized: true,
      enrolled: [['Gsigner-a', '{signer-a-envelope}']],
    });
    repository.createSigner(protectedSigner('signer-a'));

    await expect(disableSystemAuth(dependencies)).resolves.toEqual({
      available: true,
      domainInitialized: false,
      protectedSignerCount: 1,
      enrolledSignerCount: 0,
    });
    expect(sdk.removeSystemAuthDomain).toHaveBeenCalledTimes(1);
  });

  it('does not report System Auth as disabled when native domain removal fails', async () => {
    const {repository, sdk, dependencies} = createDependencies({
      domainInitialized: true,
      enrolled: [['Gsigner-a', '{signer-a-envelope}']],
    });
    repository.createSigner(protectedSigner('signer-a'));
    sdk.removeSystemAuthDomain.mockRejectedValueOnce(new Error('native-remove-failed'));

    await expect(disableSystemAuth(dependencies)).rejects.toThrow('native-remove-failed');
    expect(sdk.removeSystemAuthDomain).toHaveBeenCalledTimes(1);
    await expect(getSystemAuthStatus(dependencies)).resolves.toMatchObject({
      domainInitialized: true,
      enrolledSignerCount: 1,
    });
  });

});
