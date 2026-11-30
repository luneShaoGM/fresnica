import { createNetworkAccountRepository } from '../../../capabilities/account/createNetworkAccountRepository';
import { InMemoryAccountSignerRepository } from '../../../platform/persistence/memory/InMemoryAccountSignerRepository';
import { Account, Asset, Networks, Operation, StrKey, TransactionBuilder } from '@stellar/stellar-sdk';

import type { AccountRecord } from '../../../capabilities/account/types';
import type { AccountSignerRepository } from '../../../capabilities/account/AccountSignerRepository';
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import type { SignerRecord } from '../../../capabilities/signer/types';
import { createDappTransactionSigner } from '../createDappTransactionSigner';

const address = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(4));
const destination = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(5));
const networkPassphrase = Networks.TESTNET;

const account: AccountRecord = {
  id: 'account-1',
  address,
  identityKind: 'classic',
  networkId: 'stellar-testnet',
  label: 'Test',
  sortOrder: 0,
  hidden: false,
  createdAt: new Date('2026-10-27T00:00:00Z'),
  updatedAt: new Date('2026-10-27T00:00:00Z'),
};

const signer: SignerRecord = {
  id: 'signer-1',
  publicKey: address,
  kind: 'protected-software',
  envelopeJson: '{"protected":true}',
  createdAt: account.createdAt,
  updatedAt: account.updatedAt,
};

function envelope(): string {
  return new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase })
    .addOperation(Operation.payment({ destination, asset: Asset.native(), amount: '2' }))
    .setTimeout(30)
    .build()
    .toXDR();
}

describe('createDappTransactionSigner', () => {
  it.each([true, false])(
    'reviews Classic path payment bounds and signs unchanged XDR (strict send: %s)',
    async strictSend => {
      const issuer = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(6));
      const otherIssuer = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(7));
      const sendAsset = Asset.native();
      const destAsset = new Asset('USD', issuer);
      const path = [new Asset('USD', otherIssuer), new Asset('EUR', issuer)];
      const payment = strictSend
        ? Operation.pathPaymentStrictSend({ sendAsset, sendAmount: '3', destination, destAsset, destMin: '2', path })
        : Operation.pathPaymentStrictReceive({
            sendAsset,
            sendMax: '3',
            destination,
            destAsset,
            destAmount: '2',
            path,
          });
      const build = (operations: (typeof payment)[]) => {
        const tx = new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase });
        for (const operation of operations) tx.addOperation(operation);
        return tx.setTimeout(30).build().toXDR();
      };
      const transactionXdrBase64 = build([payment]);
      const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
      const sign = createDappTransactionSigner({
        sdk: { signWithPassphrase } as unknown as FresnicaSdkPort,
        repository: {
          getAccount: () => account,
          listSignersForAccount: () => [signer],
        } as unknown as AccountSignerRepository,
      });
      const input = {
        accountId: account.id,
        accountAddress: address,
        networkId: account.networkId,
        networkPassphrase,
        transactionXdrBase64,
      };
      await expect(
        sign({ ...input, phase: 'inspect', transactionXdrBase64: build([payment, payment]) }),
      ).resolves.toEqual({ status: 'invalid' });
      const result = await sign({ ...input, phase: 'inspect' });
      expect(result).toMatchObject({
        status: 'ready',
        intent: {
          operations: [
            {
              type: strictSend ? 'path-payment-strict-send' : 'path-payment-strict-receive',
              destination,
              sendAsset: { code: 'XLM' },
              destinationAsset: { code: 'USD', issuer },
              sendAmount: '3.0000000',
              destinationAmount: '2.0000000',
              path: [
                { code: 'USD', issuer: otherIssuer },
                { code: 'EUR', issuer },
              ],
            },
          ],
        },
      });
      if (result.status !== 'ready') throw new Error('no-path-payment-intent');
      expect(signWithPassphrase).not.toHaveBeenCalled();
      const approval = {
        ...input,
        phase: 'sign' as const,
        reviewedHash: result.intent.hash,
        appPassphrase: 'test app passphrase',
        isCurrent: () => true,
      };
      await expect(sign({ ...approval, networkPassphrase: Networks.PUBLIC })).resolves.toEqual({ status: 'invalid' });
      expect(signWithPassphrase).not.toHaveBeenCalled();
      await expect(sign(approval)).resolves.toMatchObject({ status: 'signed', signerAddress: address });
      expect(signWithPassphrase).toHaveBeenCalledTimes(1);
      expect(signWithPassphrase).toHaveBeenCalledWith({
        appPassphrase: approval.appPassphrase,
        envelopeJson: signer.envelopeJson,
        expectedSignerPublicKey: address,
        transactionXdrBase64,
        networkPassphrase,
      });
    },
  );

  it('inspects the target-network context of an existing Classic wallet but rejects another network before auth', async () => {
    const records = new InMemoryAccountSignerRepository();
    records.createAccountWithSigner({
      account: { ...account, networkId: 'stellar-mainnet' },
      signer,
      attachedAt: account.createdAt,
    });
    const sdk = { hasSignerSystemAuth: jest.fn() } as unknown as FresnicaSdkPort;
    const sign = createDappTransactionSigner({
      sdk,
      repository: createNetworkAccountRepository(records, 'stellar-testnet'),
    });
    const input = {
      phase: 'inspect' as const,
      accountId: account.id,
      accountAddress: address,
      networkId: 'stellar-testnet',
      networkPassphrase,
      transactionXdrBase64: envelope(),
    };
    await expect(sign(input)).resolves.toMatchObject({ status: 'ready' });
    await expect(sign({ ...input, networkId: 'stellar-mainnet' })).resolves.toEqual({ status: 'unsupported-signer' });
    expect(sdk.hasSignerSystemAuth).not.toHaveBeenCalled();
    expect(records.getAccount(account.id)?.networkId).toBe('stellar-mainnet');
  });

  it('inspects the exact envelope and signs that same XDR', async () => {
    const transactionXdrBase64 = envelope();
    const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
    const sdk = {
      hasSignerSystemAuth: jest.fn().mockResolvedValue(true),
      signWithPassphrase,
    } as unknown as FresnicaSdkPort;
    const repository = {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository;
    const sign = createDappTransactionSigner({ sdk, repository });
    const input = {
      accountId: account.id,
      accountAddress: address,
      networkId: account.networkId,
      networkPassphrase,
      transactionXdrBase64,
    };

    const inspected = await sign({ ...input, phase: 'inspect' });
    expect(inspected).toMatchObject({
      status: 'ready',
      intent: { source: address, fee: '100', operations: [{ destination, amount: '2.0000000', assetCode: 'XLM' }] },
    });
    if (inspected.status !== 'ready') throw new Error('invalid-inspection');
    await expect(
      sign({
        appPassphrase: 'test app passphrase',
        ...input,
        phase: 'sign',
        reviewedHash: inspected.intent.hash,
        isCurrent: () => true,
      }),
    ).resolves.toEqual({
      status: 'signed',
      signedTransaction: 'signed-envelope',
      signerAddress: address,
    });
    expect(signWithPassphrase).toHaveBeenCalledWith(expect.objectContaining({ transactionXdrBase64 }));
  });

  it('refuses to sign changed destinations and stale authorization before native auth', async () => {
    const signWithPassphrase = jest.fn().mockResolvedValue('signed-envelope');
    const sdk = {
      hasSignerSystemAuth: jest.fn().mockResolvedValue(true),
      signWithPassphrase,
    } as unknown as FresnicaSdkPort;
    const repository = {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository;
    const sign = createDappTransactionSigner({ sdk, repository });
    const first = envelope();
    const inspected = await sign({
      phase: 'inspect',
      accountId: account.id,
      accountAddress: address,
      networkId: account.networkId,
      networkPassphrase,
      transactionXdrBase64: first,
    });
    if (inspected.status !== 'ready') throw new Error('no-intent');
    const changed = new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase })
      .addOperation(Operation.payment({ destination: address, asset: Asset.native(), amount: '2' }))
      .setTimeout(30)
      .build()
      .toXDR();
    const fields = { accountId: account.id, accountAddress: address, networkId: account.networkId, networkPassphrase };
    await expect(
      sign({
        appPassphrase: 'test app passphrase',
        ...fields,
        phase: 'sign',
        transactionXdrBase64: changed,
        reviewedHash: inspected.intent.hash,
        isCurrent: () => true,
      }),
    ).resolves.toEqual({ status: 'invalid' });
    await expect(
      sign({
        appPassphrase: 'test app passphrase',
        ...fields,
        phase: 'sign',
        transactionXdrBase64: first,
        reviewedHash: inspected.intent.hash,
        isCurrent: () => false,
      }),
    ).resolves.toEqual({ status: 'invalid' });
    expect(signWithPassphrase).not.toHaveBeenCalled();
  });

  it('rejects an envelope that cannot be parsed before asking for a signature', async () => {
    const sdk = { hasSignerSystemAuth: jest.fn() } as unknown as FresnicaSdkPort;
    const repository = {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository;
    const sign = createDappTransactionSigner({ sdk, repository });

    await expect(
      sign({
        phase: 'inspect',
        accountId: account.id,
        accountAddress: address,
        networkId: account.networkId,
        networkPassphrase,
        transactionXdrBase64: 'AAAA',
      }),
    ).resolves.toEqual({ status: 'invalid' });
    expect(sdk.hasSignerSystemAuth).not.toHaveBeenCalled();
  });

  it('separately reviews account creation and positive Classic trustline limits', async () => {
    const sdk = { signWithPassphrase: jest.fn() } as unknown as FresnicaSdkPort;
    const repository = {
      getAccount: () => account,
      listSignersForAccount: () => [signer],
    } as unknown as AccountSignerRepository;
    const sign = createDappTransactionSigner({ sdk, repository });
    const builder = () => new TransactionBuilder(new Account(address, '7'), { fee: '100', networkPassphrase });
    const inspection = (transactionXdrBase64: string) =>
      sign({
        phase: 'inspect',
        accountId: account.id,
        accountAddress: address,
        networkId: account.networkId,
        networkPassphrase,
        transactionXdrBase64,
      });
    const create = Operation.createAccount({ destination, startingBalance: '5' });
    const line = (limit: string) => Operation.changeTrust({ asset: new Asset('USD', destination), limit });
    await expect(inspection(builder().addOperation(create).setTimeout(30).build().toXDR())).resolves.toMatchObject({
      status: 'ready',
      intent: { operations: [{ type: 'create-account', destination, amount: '5.0000000' }] },
    });
    await expect(inspection(builder().addOperation(line('4')).setTimeout(30).build().toXDR())).resolves.toMatchObject({
      status: 'ready',
      intent: { operations: [{ type: 'change-trust', assetIssuer: destination, limit: '4.0000000' }] },
    });
    await expect(inspection(builder().addOperation(line('0')).setTimeout(30).build().toXDR())).resolves.toEqual({
      status: 'invalid',
    });
    await expect(
      inspection(builder().addOperation(line('4')).addOperation(create).setTimeout(30).build().toXDR()),
    ).resolves.toEqual({ status: 'invalid' });
    expect(sdk.signWithPassphrase).not.toHaveBeenCalled();
  });
});
