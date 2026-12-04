import { Account, Asset, Networks, Operation, StrKey, TransactionBuilder } from '@stellar/stellar-sdk';

import { createDappTransactionSigner } from '../../../app/navigation/createDappTransactionSigner';
import type { AccountSignerRepository } from '../../../capabilities/account/AccountSignerRepository';
import type { FresnicaSdkPort } from '../../../capabilities/ports/FresnicaSdkPort';
import { readHorizonDappCancellationSnapshot } from '../readHorizonDappCancellationSnapshot';

const endpoint = 'https://horizon-fixture.test';
const otherEndpoint = 'https://other-fixture.test';
const address = (value: number) => StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(value));
const owner = address(41);
const issuer = address(42);
const fixedTime = Date.UTC(2031, 0, 1);

function fixtureResponse(
  url: string,
  body: unknown,
  latest: string | null,
  options: { status?: number; redirected?: boolean; age?: string } = {},
): Response {
  const status = options.status ?? 200;
  return {
    url,
    redirected: options.redirected ?? false,
    status,
    ok: status === 200,
    json: async () => body,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'latest-ledger' ? latest : name.toLowerCase() === 'age' ? (options.age ?? null) : null,
    },
  } as unknown as Response;
}

const native = { asset_type: 'native' };
const credit = { asset_type: 'credit_alphanum4', asset_code: 'USD', asset_issuer: issuer };
const accountBody = {
  account_id: owner,
  sequence: '11',
  subentry_count: 2,
  num_sponsoring: 0,
  num_sponsored: 0,
  flags: { auth_required: false, auth_clawback_enabled: false },
  last_modified_ledger: 203,
  balances: [
    { ...native, balance: '30', selling_liabilities: '8', buying_liabilities: '0' },
    {
      ...credit,
      balance: '0',
      limit: '100',
      selling_liabilities: '0',
      buying_liabilities: '16',
      is_authorized: true,
      is_authorized_to_maintain_liabilities: true,
    },
  ],
};
const bodyForOffer = (id: string, amount = id === '73' ? '3' : '2') => ({
  id,
  seller: owner,
  selling: native,
  buying: credit,
  amount,
  price_r: { n: 2, d: 1 },
  last_modified_ledger: 200,
});
function ledgerBody(sequence: number, close = fixedTime - 1_000) {
  return {
    _embedded: {
      records: [
        {
          sequence,
          base_fee_in_stroops: 100,
          base_reserve_in_stroops: 5_000_000,
          closed_at: new Date(close).toISOString(),
        },
      ],
    },
  };
}

function harness() {
  const state = { ledger: 210, close: fixedTime - 1_000, firstAmount: '3' };
  const defaultRead = async (url: string) => {
    const path = new URL(url).pathname;
    const offerId = path.split('/')[2];
    const tag = String(state.ledger);
    if (path.startsWith('/accounts/')) return fixtureResponse(url, accountBody, tag);
    if (path === '/ledgers') return fixtureResponse(url, ledgerBody(state.ledger, state.close), null);
    return fixtureResponse(url, bodyForOffer(offerId, offerId === '73' ? state.firstAmount : '2'), tag);
  };
  const http = jest.fn<Promise<Response>, [string, RequestInit?]>(defaultRead);
  const read = (signal = new AbortController().signal) =>
    readHorizonDappCancellationSnapshot(endpoint, owner, ['73', '12'], signal, http as typeof fetch);

  const nativeSignature = jest.fn().mockResolvedValue('simulated-signature');
  const wallet = createDappTransactionSigner({
    sdk: { signWithPassphrase: nativeSignature } as unknown as FresnicaSdkPort,
    repository: {
      getAccount: () => ({ id: 'fixture', address: owner, networkId: 'stellar-testnet' }),
      listSignersForAccount: () => [{ id: 'signer', kind: 'protected-software', publicKey: owner, envelopeJson: '{}' }],
    } as unknown as AccountSignerRepository,
    loadMemoAccount: async () => {
      throw new Error('the generic owner read must never substitute for the batch port');
    },
    loadOwnedOffer: async () => {
      throw new Error('individual reads must never bypass the same-ledger port');
    },
    loadCancellationSnapshot: (address, ids, signal = new AbortController().signal) =>
      readHorizonDappCancellationSnapshot(endpoint, address, ids, signal, http as typeof fetch),
  });
  const envelope = new TransactionBuilder(new Account(owner, '11'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  });
  for (const offerId of ['73', '12']) {
    envelope.addOperation(
      Operation.manageSellOffer({
        offerId,
        selling: Asset.native(),
        buying: new Asset('USD', issuer),
        price: '2',
        amount: '0',
      }),
    );
  }
  const transactionXdrBase64 = envelope.setTimeout(30).build().toXDR();
  const context = {
    transactionXdrBase64,
    accountId: 'fixture',
    accountAddress: owner,
    networkId: 'stellar-testnet',
    networkPassphrase: Networks.TESTNET,
  };
  const inspect = () => wallet({ ...context, phase: 'inspect' });
  async function ready() {
    const result = await inspect();
    if (result.status !== 'ready') throw new Error('expected a coherent review');
    return result.intent;
  }
  const approve = (intent: Awaited<ReturnType<typeof ready>>, remainingMs = 10_000) =>
    wallet({
      ...context,
      phase: 'sign',
      reviewedHash: intent.hash,
      reviewedClassicCombination: intent.classicCombination,
      classicPreflightLifetime: {
        deadlineMonotonicMs: performance.now() + remainingMs,
        signal: new AbortController().signal,
      },
      appPassphrase: 'fixture only',
      isCurrent: () => true,
    });
  return { state, read, http, defaultRead, nativeSignature, inspect, ready, approve, transactionXdrBase64 };
}

describe('Horizon same-ledger dApp batch cancellation', () => {
  beforeEach(() => jest.useFakeTimers({ now: fixedTime }));
  afterEach(() => jest.useRealTimers());

  it('uses the same endpoint and ledger for account, fee/reserve and all selected orders, then signs only original bytes', async () => {
    const setup = harness();
    const review = await setup.ready();
    expect(review.classicCombination).toMatchObject({
      kind: 'order-cancel-batch',
      latestLedger: 210,
      maxDebitedXlm: '0.0000200',
      canceledOffers: [
        { id: '73', amount: '3' },
        { id: '12', amount: '2' },
      ],
    });
    expect(setup.http.mock.calls.map(([url]) => url)).toEqual([
      endpoint + '/accounts/' + owner,
      endpoint + '/ledgers?limit=1&order=desc',
      endpoint + '/offers/73',
      endpoint + '/offers/12',
    ]);
    expect(
      setup.http.mock.calls.every(
        ([, options]) =>
          options?.cache === undefined &&
          options?.redirect === 'error' &&
          options.credentials === 'omit' &&
          !!options.signal &&
          (options.headers as Record<string, string>)['Cache-Control'] === 'no-store, no-cache',
      ),
    ).toBe(true);
    setup.state.ledger = 211;
    await expect(setup.approve(review)).resolves.toMatchObject({ status: 'signed' });
    expect(setup.nativeSignature).toHaveBeenCalledTimes(1);
    expect(setup.nativeSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionXdrBase64: setup.transactionXdrBase64,
        expectedSignerPublicKey: owner,
      }),
    );
  });

  it('rejects the partial fill between two responses even if the aggregate liabilities still cover the old offer', async () => {
    const setup = harness();
    const review = await setup.ready();
    let readFirst: () => void = () => undefined;
    const firstBodyRead = new Promise<void>(resolve => {
      readFirst = resolve;
    });
    let beginLater: () => void = () => undefined;
    const laterStarted = new Promise<void>(resolve => {
      beginLater = resolve;
    });
    let completeLater: (result: Response) => void = () => undefined;
    const pending = new Promise<Response>(resolve => {
      completeLater = resolve;
    });
    setup.http.mockImplementation(async url => {
      if (url.endsWith('/offers/73')) {
        const response = await setup.defaultRead(url);
        return {
          ...response,
          json: async () => {
            const body: unknown = await response.json();
            readFirst();
            return body;
          },
        } as Response;
      }
      if (!url.endsWith('/offers/12')) return setup.defaultRead(url);
      beginLater();
      return pending;
    });
    const approval = setup.approve(review);
    await Promise.all([firstBodyRead, laterStarted]);
    // The first selected order was already fetched at ledger 210; another participant fills part
    // of it before the other response arrives. The seller's unchanged sequence/liability headroom
    // alone cannot establish the old quantities, but unlike last_modified_ledger the tags differ.
    setup.state.firstAmount = '2.5';
    setup.state.ledger = 211;
    completeLater(fixtureResponse(endpoint + '/offers/12', bodyForOffer('12'), '211'));
    await expect(approval).resolves.toEqual({ status: 'invalid' });
    expect(setup.http).toHaveBeenCalledTimes(8); // no second attempt or implicit fallback
    expect(setup.nativeSignature).not.toHaveBeenCalled();
  });

  it.each([
    'missing header',
    'noncanonical header',
    'missing order',
    'foreign response',
    'cached response',
    'wrong fee ledger',
  ] as const)('fails closed for %s without a native operation', async failure => {
    const setup = harness();
    setup.http.mockImplementation(async url => {
      if (failure === 'wrong fee ledger' && url.includes('/ledgers?'))
        return fixtureResponse(url, ledgerBody(209), null);
      if (!url.endsWith('/offers/73')) return setup.defaultRead(url);
      const body = bodyForOffer('73');
      if (failure === 'missing header') return fixtureResponse(url, body, null);
      if (failure === 'noncanonical header') return fixtureResponse(url, body, '0210');
      if (failure === 'missing order') return fixtureResponse(url, body, '210', { status: 404 });
      if (failure === 'foreign response') return fixtureResponse(otherEndpoint + '/offers/73', body, '210');
      if (failure === 'cached response') return fixtureResponse(url, body, '210', { age: '1' });
      return setup.defaultRead(url);
    });
    await expect(setup.inspect()).resolves.toEqual({ status: 'invalid' });
    expect(setup.nativeSignature).not.toHaveBeenCalled();
  });

  it('rejects a coherent but stale node and an older still-fresh response at approval', async () => {
    const setup = harness();
    const review = await setup.ready();
    setup.state.close = fixedTime - 30_001;
    await expect(setup.read()).rejects.toThrow('dapp-cancellation-ledger-unavailable');
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    setup.state.close = fixedTime - 2_000;
    setup.state.ledger = 209;
    await expect(setup.approve(review)).resolves.toEqual({ status: 'invalid' });
    expect(setup.nativeSignature).not.toHaveBeenCalled();
  });

  it('releases the original attempt at expiry and drops a late transport error', async () => {
    const setup = harness();
    const review = await setup.ready();
    let rejectRead: (reason: Error) => void = () => undefined;
    setup.http.mockImplementation(async url => {
      if (!url.endsWith('/offers/12')) return setup.defaultRead(url);
      return new Promise((_resolve, reject) => {
        rejectRead = reject;
      });
    });
    const result = setup.approve(review, 500);
    await jest.advanceTimersByTimeAsync(500);
    await expect(result).resolves.toEqual({ status: 'invalid' });
    rejectRead(new Error('late read failed'));
    await jest.advanceTimersByTimeAsync(0);
    expect(setup.nativeSignature).not.toHaveBeenCalled();
  });
});
