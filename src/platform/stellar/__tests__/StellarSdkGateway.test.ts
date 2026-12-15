import {
  Account,
  Asset,
  Memo,
  Networks,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import { assertPathPaymentPreflight } from '../../../capabilities/path-payment/preflightPathPayment';
import type { PathPaymentPreflightGatewayPort, PathPaymentQuote } from '../../../capabilities/path-payment/types';

import { StellarSdkGateway, mapBalance } from '../StellarSdkGateway';
import type { HorizonAccountLike, HorizonOperationLike, HorizonServerLike } from '../types';

const sourceAddress = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(1));
const destinationAddress = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(2));
const signerAddress = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(3));

const TEST_GATEWAY_CONFIG = Object.freeze({
  network: Object.freeze({ id: 'stellar-testnet', networkPassphrase: Networks.TESTNET }),
  horizonUrl: 'https://horizon-testnet.stellar.org',
});

function horizonAccount(): HorizonAccountLike {
  return Object.assign(new Account(sourceAddress, '100'), {
    account_id: sourceAddress,
    subentry_count: 0,
    num_sponsoring: 0,
    num_sponsored: 0,
    flags: {
      auth_required: false,
      auth_clawback_enabled: false,
    },
    thresholds: {
      low_threshold: 1,
      med_threshold: 2,
      high_threshold: 3,
    },
    signers: [
      { key: sourceAddress, weight: 1, type: 'ed25519_public_key' },
      { key: signerAddress, weight: 2, type: 'ed25519_public_key' },
    ],
    balances: [],
  });
}

function operation(id: string): HorizonOperationLike {
  return {
    id,
    paging_token: id,
    type: 'payment',
    type_i: 1,
    created_at: '2026-08-31T00:00:00Z',
    transaction_hash: `tx-${id}`,
    transaction_successful: true,
    source_account: sourceAddress,
    from: sourceAddress,
    to: destinationAddress,
    amount: '1.0000000',
    asset_type: 'native',
  };
}

function normalizedOperation(id: string) {
  return {
    successful: true,
    id,
    pagingToken: id,
    type: 'payment',
    occurredAt: '2026-08-31T00:00:00Z',
    transactionHash: `tx-${id}`,
    sourceAccount: sourceAddress,
    from: sourceAddress,
    to: destinationAddress,
    amount: '1.0000000',
    asset: { kind: 'native' },
  };
}

function server(account = horizonAccount()): jest.Mocked<HorizonServerLike> {
  return {
    loadAccount: jest.fn().mockResolvedValue(account),
    loadAccountOperations: jest.fn().mockResolvedValue({ records: [] }),
    loadOperation: jest.fn().mockResolvedValue(operation('900')),
    loadLedgerParameters: jest.fn().mockResolvedValue({
      base_fee_in_stroops: 100,
      base_reserve_in_stroops: 5_000_000,
    }),
    loadLiquidityPool: jest.fn().mockResolvedValue({ id: 'pool-id', reserves: [] }),
    loadTransaction: jest.fn(),
    submitTransaction: jest.fn(),
  };
}

function transactionHashHex(xdr: string): string {
  const transaction = new Transaction(xdr, Networks.TESTNET);
  return Array.from(transaction.hash())
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function paymentXdr(gateway: StellarSdkGateway): Promise<string> {
  const built = await gateway.buildPayment({
    operation: 'payment',
    source: sourceAddress,
    destination: destinationAddress,
    asset: { kind: 'native' },
    amount: '1.2500000',
    memo: { type: 'text', value: 'hello' },
    baseFee: '100',
  });
  return built.transactionXdrBase64;
}

describe('StellarSdkGateway as isolated Path Payment read-only preflight port', () => {
  it('binds exact gateway network/StrKey validation and reads state without any transaction builder', async () => {
    const account = horizonAccount();
    account.balances = [
      { asset_type: 'native', balance: '20.0000000', selling_liabilities: '0', buying_liabilities: '0' },
    ];
    const horizon = server(account);
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);
    const port: PathPaymentPreflightGatewayPort = gateway;
    expect(port.network).toEqual(TEST_GATEWAY_CONFIG.network);
    expect(port.isClassicAccountAddress(sourceAddress)).toBe(true);
    expect(port.isClassicAccountAddress('MSOURCE')).toBe(false);
    const now = 1_782_000_000_000;
    const quote: PathPaymentQuote = {
      request: {
        network: TEST_GATEWAY_CONFIG.network,
        source: sourceAddress,
        destination: sourceAddress,
        sourceAsset: { kind: 'native' },
        destinationAsset: { kind: 'credit', code: 'USD', issuer: sourceAddress },
        mode: 'strict_send',
        fixedAmount: '5.0000000',
      },
      sourceAmount: '5.0000000',
      destinationAmount: '10.0000000',
      path: [],
      quotedAtUnixMs: now,
      expiresAtUnixMs: now + 30_000,
      quotedAtMonotonicMs: 20_000,
    };
    await expect(
      assertPathPaymentPreflight(
        {
          gateway: port,
          network: TEST_GATEWAY_CONFIG.network,
          clock: { nowUnixMs: () => now + 1_000, nowMonotonicMs: () => 21_000 },
        },
        { address: sourceAddress, networkId: TEST_GATEWAY_CONFIG.network.id, identityKind: 'classic' },
        quote,
        0,
      ),
    ).resolves.toBeUndefined();
    expect(horizon.loadAccount).toHaveBeenCalledTimes(1);
    expect(horizon.loadLedgerParameters).toHaveBeenCalledTimes(1);
    expect(horizon.submitTransaction).not.toHaveBeenCalled();
  });
});

describe('StellarSdkGateway', () => {
  it('maps Horizon thresholds and typed Ed25519 signers into ledger authorization', async () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());

    await expect(gateway.loadAccountAuthorization(sourceAddress)).resolves.toEqual({
      address: sourceAddress,
      thresholds: { low: 1, medium: 2, high: 3 },
      signers: [
        { kind: 'ed25519', publicKey: sourceAddress, weight: 1 },
        { kind: 'ed25519', publicKey: signerAddress, weight: 2 },
      ],
    });
  });

  it('preserves non-Ed25519 ledger signer identity kinds', async () => {
    const account = horizonAccount();
    account.signers = [
      { key: 'PREAUTH', weight: 1, type: 'preauth_tx' },
      { key: 'HASHX', weight: 2, type: 'sha256_hash' },
      { key: 'PAYLOAD', weight: 3, type: 'ed25519_signed_payload' },
    ];
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(account));

    await expect(gateway.loadAccountAuthorization(sourceAddress)).resolves.toMatchObject({
      signers: [
        { kind: 'preauth-tx', key: 'PREAUTH', weight: 1 },
        { kind: 'hash-x', key: 'HASHX', weight: 2 },
        { kind: 'signed-payload', key: 'PAYLOAD', weight: 3 },
      ],
    });
  });

  it('fails closed on an unknown Horizon signer type', async () => {
    const account = horizonAccount();
    account.signers = [{ key: 'UNKNOWN', weight: 1, type: 'future_signer_type' }];
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(account));

    await expect(gateway.loadAccountAuthorization(sourceAddress)).rejects.toThrow(
      'unsupported-ledger-signer-type:future_signer_type',
    );
  });

  it('maps native, issued and liquidity-pool balances without numeric conversion', async () => {
    const account = horizonAccount();
    account.balances = [
      { asset_type: 'native', balance: '12.3456789' },
      {
        asset_type: 'credit_alphanum4',
        balance: '7.0000001',
        asset_code: 'USD',
        asset_issuer: signerAddress,
      },
      {
        asset_type: 'liquidity_pool_shares',
        balance: '0.1250000',
        liquidity_pool_id: 'pool-id',
      },
    ];
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(account));

    await expect(gateway.loadAccountBalances(sourceAddress)).resolves.toEqual({
      status: 'active',
      address: sourceAddress,
      balances: [
        { kind: 'native', balance: '12.3456789' },
        { kind: 'credit', balance: '7.0000001', code: 'USD', issuer: signerAddress },
        {
          kind: 'liquidity-pool-share',
          balance: '0.1250000',
          liquidityPoolId: 'pool-id',
        },
      ],
    });
  });

  it.each(['credit_alphanum4', 'credit_alphanum12'])('preserves all public credit facts from %s', asset_type => {
    expect(mapBalance({ asset_type, asset_code: 'USD', asset_issuer: signerAddress,
      balance: '7.0000001', limit: '922337203685.4775807',
      buying_liabilities: '0.0000001', selling_liabilities: '2.0000001',
      is_authorized: false, is_authorized_to_maintain_liabilities: true, is_clawback_enabled: false,
    })).toEqual({ kind: 'credit', code: 'USD', issuer: signerAddress,
      balance: '7.0000001', limit: '922337203685.4775807',
      buyingLiabilities: '0.0000001', sellingLiabilities: '2.0000001',
      isAuthorized: false, isAuthorizedToMaintainLiabilities: true, isClawbackEnabled: false,
    });
  });

  it('does not invent missing Horizon authorization or liability fields', () => {
    expect(mapBalance({ asset_type: 'credit_alphanum4', asset_code: 'USD', asset_issuer: signerAddress,
      balance: '1.0000000',
    })).toEqual({ kind: 'credit', code: 'USD', issuer: signerAddress, balance: '1.0000000' });
  });

  it('maps the account facts required by Trustline preflight', async () => {
    const account = horizonAccount();
    account.subentry_count = 4;
    account.num_sponsoring = 2;
    account.num_sponsored = 1;
    account.flags = { auth_required: true, auth_clawback_enabled: true };
    account.balances = [
      {
        asset_type: 'native',
        balance: '20.0000000',
        selling_liabilities: '1.0000000',
      },
      {
        asset_type: 'credit_alphanum4',
        balance: '3.0000000',
        buying_liabilities: '0.5000000',
        selling_liabilities: '0.2500000',
        asset_code: 'USD',
        asset_issuer: signerAddress,
        is_authorized: false,
        is_authorized_to_maintain_liabilities: true,
        is_clawback_enabled: true,
      },
    ];

    await expect(
      new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(account)).loadAccountState(sourceAddress),
    ).resolves.toEqual({
      status: 'active',
      account: {
        address: sourceAddress,
        subentryCount: 4,
        numSponsoring: 2,
        numSponsored: 1,
        memoRequired: false,
        flags: { authRequired: true, authClawbackEnabled: true },
        balances: [
          {
            kind: 'native',
            balance: '20.0000000',
            buyingLiabilities: '0',
            sellingLiabilities: '1.0000000',
          },
          {
            kind: 'credit',
            balance: '3.0000000',
            buyingLiabilities: '0.5000000',
            sellingLiabilities: '0.2500000',
            code: 'USD',
            issuer: signerAddress,
            isAuthorized: false,
            isAuthorizedToMaintainLiabilities: true,
            isClawbackEnabled: true,
          },
        ],
      },
    });
  });

  it('preserves the raw canonical sequence from Horizon, including beyond JS safe integer range', async () => {
    const account = horizonAccount();
    Object.defineProperty(account, 'sequence', { value: '9007199254740993', configurable: true });
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(account));
    await expect(gateway.loadAccountState(sourceAddress)).resolves.toMatchObject({
      status: 'active', account: { address: sourceAddress, sequence: '9007199254740993' },
    });

    for (const damaged of [undefined, 9_007_199_254_740_992, '00100', '1e2', '-1', '9223372036854775808']) {
      Object.defineProperty(account, 'sequence', { value: damaged, configurable: true });
      const state = await gateway.loadAccountState(sourceAddress);
      expect(state.status).toBe('active');
      if (state.status === 'active') expect(state.account).not.toHaveProperty('sequence');
    }
  });

  it('treats an omitted Horizon trustline clawback flag as disabled', async () => {
    const account = horizonAccount();
    account.balances = [
      {
        asset_type: 'credit_alphanum12',
        balance: '0.0000000',
        limit: '708269837873.6765000',
        buying_liabilities: '0.0000000',
        selling_liabilities: '0.0000000',
        asset_code: 'MiXeD',
        asset_issuer: signerAddress,
        is_authorized: true,
        is_authorized_to_maintain_liabilities: true,
      },
    ];

    await expect(
      new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(account)).loadAccountState(sourceAddress),
    ).resolves.toMatchObject({
      status: 'active',
      account: {
        balances: [
          {
            kind: 'credit',
            code: 'MiXeD',
            issuer: signerAddress,
            isAuthorized: true,
            isAuthorizedToMaintainLiabilities: true,
            isClawbackEnabled: false,
          },
        ],
      },
    });
  });

  it('returns inactive when Horizon reports the account does not exist', async () => {
    const horizon = server();
    horizon.loadAccount.mockRejectedValue({ response: { status: 404 } });
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);

    await expect(gateway.loadAccountBalances(sourceAddress)).resolves.toEqual({
      status: 'inactive',
      address: sourceAddress,
    });
    await expect(gateway.loadAccountState(sourceAddress)).resolves.toEqual({
      status: 'inactive',
      address: sourceAddress,
    });
  });

  it('fails closed on malformed or unknown balance types', async () => {
    const malformed = horizonAccount();
    malformed.balances = [{ asset_type: 'credit_alphanum4', balance: '1.0000000' }];
    await expect(
      new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(malformed)).loadAccountBalances(sourceAddress),
    ).rejects.toThrow('invalid-horizon-credit-balance:credit_alphanum4');

    const unknown = horizonAccount();
    unknown.balances = [{ asset_type: 'future_asset', balance: '1.0000000' }];
    await expect(
      new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(unknown)).loadAccountBalances(sourceAddress),
    ).rejects.toThrow('unsupported-horizon-balance-type:future_asset');
  });

  it('loads one Horizon operation through the stable History DTO', async () => {
    const horizon = server();
    horizon.loadOperation.mockResolvedValue(operation('777'));

    await expect(
      new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon).loadOperation({
        operationId: '777',
        accountAddress: sourceAddress,
      }),
    ).resolves.toEqual({ status: 'found', record: normalizedOperation('777') });
    expect(horizon.loadOperation).toHaveBeenCalledWith('777');
  });

  it('preserves change-trust fields through the stable History gateway record', async () => {
    const horizon = server();
    horizon.loadOperation.mockResolvedValue({
      id: '778',
      paging_token: '778',
      type: 'change_trust',
      type_i: 6,
      created_at: '2026-08-31T00:00:00Z',
      transaction_hash: 'tx-778',
      transaction_successful: true,
      source_account: sourceAddress,
      asset_type: 'credit_alphanum12',
      asset_code: 'MiXeD',
      asset_issuer: signerAddress,
      trustor: sourceAddress,
      trustee: signerAddress,
      limit: '100.0000000',
    });

    await expect(
      new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon).loadOperation({
        operationId: '778',
        accountAddress: sourceAddress,
      }),
    ).resolves.toEqual({
      status: 'found',
      record: {
        successful: true,
        id: '778',
        pagingToken: '778',
        type: 'change_trust',
        occurredAt: '2026-08-31T00:00:00Z',
        transactionHash: 'tx-778',
        sourceAccount: sourceAddress,
        asset: { kind: 'credit', code: 'MiXeD', issuer: signerAddress },
        trustor: sourceAddress,
        trustee: signerAddress,
        limit: '100.0000000',
      },
    });
  });

  it('keeps operation not-found distinct from transport errors', async () => {
    const horizon = server();
    horizon.loadOperation.mockRejectedValue({ response: { status: 404 } });
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);

    await expect(gateway.loadOperation({ operationId: 'missing', accountAddress: sourceAddress })).resolves.toEqual({
      status: 'not-found',
    });

    horizon.loadOperation.mockRejectedValueOnce(new Error('timeout'));
    await expect(gateway.loadOperation({ operationId: '900', accountAddress: sourceAddress })).rejects.toThrow(
      'timeout',
    );
  });

  it('loads account operations in descending cursor pages', async () => {
    const horizon = server();
    horizon.loadAccountOperations.mockResolvedValue({
      records: [operation('300'), operation('200')],
    });
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);

    await expect(
      gateway.loadAccountOperations({
        address: sourceAddress,
        cursor: '400',
        limit: 2,
      }),
    ).resolves.toEqual({
      status: 'active',
      address: sourceAddress,
      records: [normalizedOperation('300'), normalizedOperation('200')],
      nextCursor: '200',
    });
    expect(horizon.loadAccountOperations).toHaveBeenCalledWith({
      address: sourceAddress,
      cursor: '400',
      limit: 2,
    });
  });

  it('omits a history cursor for a short final page', async () => {
    const horizon = server();
    horizon.loadAccountOperations.mockResolvedValue({ records: [operation('100')] });

    await expect(
      new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon).loadAccountOperations({
        address: sourceAddress,
        limit: 2,
      }),
    ).resolves.toEqual({
      status: 'active',
      address: sourceAddress,
      records: [normalizedOperation('100')],
    });
  });

  it('returns inactive for a missing operation-history account', async () => {
    const horizon = server();
    horizon.loadAccountOperations.mockRejectedValue({ response: { status: 404 } });

    await expect(
      new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon).loadAccountOperations({
        address: sourceAddress,
        limit: 20,
      }),
    ).resolves.toEqual({ status: 'inactive', address: sourceAddress });
  });

  it('rejects invalid Horizon operation page sizes before network access', async () => {
    const horizon = server();
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);

    await expect(gateway.loadAccountOperations({ address: sourceAddress, limit: 0 })).rejects.toThrow(
      'invalid-horizon-operation-page-limit',
    );
    await expect(gateway.loadAccountOperations({ address: sourceAddress, limit: 201 })).rejects.toThrow(
      'invalid-horizon-operation-page-limit',
    );
    expect(horizon.loadAccountOperations).not.toHaveBeenCalled();
  });

  it('normalizes ledger parameters and liquidity-pool reserve identities', async () => {
    const horizon = server();
    horizon.loadLedgerParameters.mockResolvedValue({
      base_fee_in_stroops: 120,
      base_reserve_in_stroops: 5_000_000,
    });
    horizon.loadLiquidityPool.mockResolvedValue({
      id: 'pool-id',
      reserves: [{ asset: 'native' }, { asset: `USD:${signerAddress}` }],
    });
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);

    await expect(gateway.loadLedgerParameters()).resolves.toEqual({
      baseFeeStroops: 120,
      baseReserveStroops: 5_000_000,
    });
    await expect(gateway.loadLiquidityPool('pool-id')).resolves.toEqual({
      id: 'pool-id',
      reserveAssets: ['native', `USD:${signerAddress}`],
    });
  });

  it('builds an unsigned native-asset payment on Stellar Testnet', async () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const xdr = await paymentXdr(gateway);
    const transaction = new Transaction(xdr, Networks.TESTNET);
    const operation = transaction.operations[0];

    expect(transaction.networkPassphrase).toBe(Networks.TESTNET);
    expect(transaction.signatures).toHaveLength(0);
    expect(transaction.operations).toHaveLength(1);
    expect(operation.type).toBe('payment');
    if (operation.type !== 'payment') {
      throw new Error('Expected payment operation');
    }
    expect(operation.destination).toBe(destinationAddress);
    expect(operation.amount).toBe('1.2500000');
    expect(operation.asset.isNative()).toBe(true);
    expect(transaction.memo.type).toBe('text');
  });

  it('inspects exact Payment and CreateAccount XDR into stable domain projections', async () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const payment = await gateway.buildPayment({
      operation: 'payment',
      source: sourceAddress,
      destination: destinationAddress,
      asset: { kind: 'credit', code: 'usd', issuer: signerAddress },
      amount: '2.5000000',
      memo: { type: 'text', value: '测试 memo' },
      baseFee: '100',
    });
    const paymentProjection = gateway.inspectPaymentTransaction({
      transactionXdrBase64: payment.transactionXdrBase64,
      networkPassphrase: Networks.TESTNET,
    });

    expect(paymentProjection).toMatchObject({
      source: sourceAddress,
      fee: '100',
      operation: 'payment',
      destination: destinationAddress,
      amount: '2.5000000',
      asset: { kind: 'credit', code: 'usd', issuer: signerAddress },
      memo: { type: 'text', value: '测试 memo' },
    });

    const created = await gateway.buildPayment({
      operation: 'create-account',
      source: sourceAddress,
      destination: destinationAddress,
      asset: { kind: 'native' },
      amount: '1.5000000',
      baseFee: '120',
    });
    expect(
      gateway.inspectPaymentTransaction({
        transactionXdrBase64: created.transactionXdrBase64,
        networkPassphrase: Networks.TESTNET,
      }),
    ).toMatchObject({
      operation: 'create-account',
      destination: destinationAddress,
      amount: '1.5000000',
      asset: { kind: 'native' },
      fee: '120',
    });
  });

  it('rejects Payment review XDR containing more than one operation', () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const secondOperation = new TransactionBuilder(new Account(sourceAddress, '50'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: destinationAddress,
          asset: Asset.native(),
          amount: '1.0000000',
        }),
      )
      .addOperation(
        Operation.payment({
          destination: destinationAddress,
          asset: Asset.native(),
          amount: '2.0000000',
        }),
      )
      .setTimeout(180)
      .build()
      .toXdr();

    expect(() =>
      gateway.inspectPaymentTransaction({
        transactionXdrBase64: secondOperation,
        networkPassphrase: Networks.TESTNET,
      }),
    ).toThrow('Payment review requires exactly one operation');
  });

  it('rejects Payment review XDR with an operation source override', () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const sourceOverride = new TransactionBuilder(new Account(sourceAddress, '50'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          source: sourceAddress,
          destination: destinationAddress,
          asset: Asset.native(),
          amount: '1.0000000',
        }),
      )
      .setTimeout(180)
      .build()
      .toXdr();

    expect(() =>
      gateway.inspectPaymentTransaction({
        transactionXdrBase64: sourceOverride,
        networkPassphrase: Networks.TESTNET,
      }),
    ).toThrow('Payment review does not support an operation source override');
  });

  it.each([
    { memo: { type: 'id' as const, value: '7' }, expectedType: 'id', expectedValue: '7' },
    { memo: { type: 'hash' as const, value: 'AB'.repeat(32) }, expectedType: 'hash', expectedValue: 'ab'.repeat(32) },
    { memo: { type: 'return' as const, value: 'AB'.repeat(32) }, expectedType: 'return', expectedValue: 'ab'.repeat(32) },
  ])('builds and inspects exact $expectedType memo XDR', async ({ memo, expectedType, expectedValue }) => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const built = await gateway.buildPayment({
      operation: 'payment',
      source: sourceAddress,
      destination: destinationAddress,
      asset: { kind: 'native' },
      amount: '1.0000000',
      memo,
      baseFee: '100',
    });

    expect(
      gateway.inspectPaymentTransaction({
        transactionXdrBase64: built.transactionXdrBase64,
        networkPassphrase: Networks.TESTNET,
      }).memo,
    ).toEqual({ type: expectedType, value: expectedValue });
  });

  it('inspects pre-existing MEMO_RETURN XDR without erasing its distinct memo type', () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const unsupportedMemo = new TransactionBuilder(new Account(sourceAddress, '50'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: destinationAddress,
          asset: Asset.native(),
          amount: '1.0000000',
        }),
      )
      .addMemo(Memo.return('ab'.repeat(32)))
      .setTimeout(180)
      .build()
      .toXdr();

    expect(gateway.inspectPaymentTransaction({
      transactionXdrBase64: unsupportedMemo,
      networkPassphrase: Networks.TESTNET,
    }).memo).toEqual({ type: 'return', value: 'ab'.repeat(32) });
  });

  it('rejects unknown runtime memo discriminants rather than encoding them as Return', async () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    await expect(gateway.buildPayment({
      operation: 'payment',
      source: sourceAddress,
      destination: destinationAddress,
      asset: { kind: 'native' },
      amount: '1.0000000',
      memo: { type: 'unknown', value: 'aa'.repeat(32) } as unknown as import('../../../capabilities/stellar/types').StellarPaymentMemo,
      baseFee: '100',
    })).rejects.toThrow('unsupported-payment-memo-type');
  });

  it('builds an unsigned ordinary ChangeTrust transaction with the requested limit', async () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const built = await gateway.buildChangeTrust({
      source: sourceAddress,
      code: 'USD',
      issuer: signerAddress,
      limit: '708269837873.6765',
      baseFee: '100',
    });
    const transaction = new Transaction(built.transactionXdrBase64, Networks.TESTNET);
    const changeTrust = transaction.operations[0];

    expect(transaction.signatures).toHaveLength(0);
    expect(changeTrust.type).toBe('changeTrust');
    if (changeTrust.type !== 'changeTrust') {
      throw new Error('Expected ChangeTrust operation');
    }
    expect(changeTrust.line).toBeInstanceOf(Asset);
    expect(changeTrust.limit).toBe('708269837873.6765000');
  });

  it('inspects exact ChangeTrust XDR into a stable trustline projection', async () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const added = await gateway.buildChangeTrust({
      source: sourceAddress,
      code: 'usd',
      issuer: signerAddress,
      limit: '708269837873.6765',
      baseFee: '100',
    });

    expect(
      gateway.inspectTrustlineTransaction({
        transactionXdrBase64: added.transactionXdrBase64,
        networkPassphrase: Networks.TESTNET,
      }),
    ).toMatchObject({
      source: sourceAddress,
      fee: '100',
      asset: { code: 'usd', issuer: signerAddress },
      limit: '708269837873.6765000',
    });

    const removed = await gateway.buildChangeTrust({
      source: sourceAddress,
      code: 'USD',
      issuer: signerAddress,
      limit: '0',
      baseFee: '100',
    });
    expect(
      gateway.inspectTrustlineTransaction({
        transactionXdrBase64: removed.transactionXdrBase64,
        networkPassphrase: Networks.TESTNET,
      }),
    ).not.toHaveProperty('limit');
  });

  it('fails closed when ChangeTrust XDR has an operation source override', () => {
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server());
    const xdr = new TransactionBuilder(new Account(sourceAddress, '10'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.changeTrust({
          asset: new Asset('USD', signerAddress),
          limit: '1',
          source: sourceAddress,
        }),
      )
      .setTimeout(180)
      .build()
      .toXdr();

    expect(() =>
      gateway.inspectTrustlineTransaction({
        transactionXdrBase64: xdr,
        networkPassphrase: Networks.TESTNET,
      }),
    ).toThrow('Trustline review does not support an operation source override');
  });

  it('normalizes an accepted submission', async () => {
    const horizon = server();
    horizon.submitTransaction.mockResolvedValue({ hash: 'accepted-hash', ledger: 77 });
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);
    const xdr = await paymentXdr(gateway);

    await expect(gateway.submitTransaction(xdr)).resolves.toEqual({
      status: 'accepted',
      hash: 'accepted-hash',
      ledger: 77,
    });
    expect(horizon.submitTransaction).toHaveBeenCalledWith(xdr);
  });

  it('derives and reconciles the exact network-bound transaction hash', async () => {
    const horizon = server();
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);
    const xdr = await paymentXdr(gateway);
    const hash = transactionHashHex(xdr);

    expect(gateway.transactionHash(xdr)).toBe(hash);

    horizon.loadTransaction.mockResolvedValue({ hash, ledger: 78, successful: true });
    await expect(gateway.loadTransactionOutcome(hash)).resolves.toEqual({
      status: 'confirmed',
      transactionHash: hash,
      ledger: 78,
    });

    horizon.loadTransaction.mockResolvedValue({ hash, ledger: 79, successful: false });
    await expect(gateway.loadTransactionOutcome(hash)).resolves.toEqual({
      status: 'rejected',
      transactionHash: hash,
      ledger: 79,
    });
  });

  it('keeps not-found reconciliation distinct from lookup failures and hash mismatch', async () => {
    const horizon = server();
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);
    const hash = 'expected-hash';

    horizon.loadTransaction.mockRejectedValueOnce({ response: { status: 404 } });
    await expect(gateway.loadTransactionOutcome(hash)).resolves.toEqual({
      status: 'still-unknown',
      transactionHash: hash,
    });

    horizon.loadTransaction.mockResolvedValueOnce({
      hash: 'different-hash',
      ledger: 80,
      successful: true,
    });
    await expect(gateway.loadTransactionOutcome(hash)).rejects.toThrow('horizon-transaction-hash-mismatch');

    horizon.loadTransaction.mockRejectedValueOnce(new Error('offline'));
    await expect(gateway.loadTransactionOutcome(hash)).rejects.toThrow('offline');
  });

  it('normalizes a deterministic Horizon rejection with the exact transaction hash', async () => {
    const horizon = server();
    horizon.submitTransaction.mockRejectedValue({
      response: {
        status: 400,
        data: { extras: { result_codes: { transaction: 'tx_bad_seq' } } },
      },
    });
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);
    const xdr = await paymentXdr(gateway);

    await expect(gateway.submitTransaction(xdr)).resolves.toEqual({
      status: 'rejected',
      transactionHash: transactionHashHex(xdr),
      resultCode: 'tx_bad_seq',
    });
  });

  it('preserves operation result codes for LP-specific normalization without changing the transaction hash', async () => {
    const horizon = server();
    horizon.submitTransaction.mockRejectedValue({
      response: {
        status: 400,
        data: { extras: { result_codes: { transaction: 'tx_failed', operations: ['op_under_minimum'] } } },
      },
    });
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);
    const xdr = await paymentXdr(gateway);
    await expect(gateway.submitTransaction(xdr)).resolves.toEqual({
      status: 'rejected',
      transactionHash: transactionHashHex(xdr),
      resultCode: 'tx_failed',
      operationResultCodes: ['op_under_minimum'],
    });
  });

  it('preserves current pool-share sponsorship for withdrawal review', async () => {
    const account = horizonAccount();
    account.balances = [
      { asset_type: 'liquidity_pool_shares', balance: '1', liquidity_pool_id: 'a'.repeat(64), sponsor: signerAddress },
    ];
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, server(account));
    await expect(gateway.loadAccountState(sourceAddress)).resolves.toMatchObject({
      status: 'active',
      account: { balances: [{ kind: 'liquidity-pool-share', sponsor: signerAddress }] },
    });
  });

  it('normalizes a transport failure as uncertain without claiming rejection', async () => {
    const horizon = server();
    horizon.submitTransaction.mockRejectedValue(new Error('timeout'));
    const gateway = new StellarSdkGateway(TEST_GATEWAY_CONFIG, horizon);
    const xdr = await paymentXdr(gateway);

    await expect(gateway.submitTransaction(xdr)).resolves.toEqual({
      status: 'uncertain',
      transactionHash: transactionHashHex(xdr),
    });
    expect(horizon.submitTransaction).toHaveBeenCalledTimes(1);
  });
});

it('carries successful actual path legs, never substituting path limits', () => {
  const { mapHistoryOperationRecord } = jest.requireActual(
    '../StellarSdkGateway',
  ) as typeof import('../StellarSdkGateway');
  for (const type of ['path_payment_strict_send', 'path_payment_strict_receive']) {
    const input = {
      ...operation('path'),
      type,
      source_amount: '3.1234567',
      source_asset_type: 'native',
      source_max: '999',
      destination_min: '0.1',
      amount: '2.0000001',
      asset_type: 'credit_alphanum4',
      asset_code: 'USD',
      asset_issuer: signerAddress,
      from_muxed: 'M' + 'A'.repeat(68),
    };
    const result = mapHistoryOperationRecord(input);
    expect(result).toMatchObject({
      successful: true,
      sourceAmount: '3.1234567',
      amount: '2.0000001',
      sourceAsset: { kind: 'native' },
      asset: { kind: 'credit', code: 'USD', issuer: signerAddress },
      fromMuxed: input.from_muxed,
    });
    expect(result).not.toHaveProperty('sourceMax');
    for (const transaction_successful of [false, undefined, 'true', 1]) {
      expect(mapHistoryOperationRecord({ ...input, transaction_successful } as HorizonOperationLike).successful).toBe(
        transaction_successful === false ? false : undefined,
      );
    }
  }
});
