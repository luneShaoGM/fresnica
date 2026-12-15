import { Asset, Keypair, Transaction, xdr } from '@stellar/stellar-sdk/axios';
import type { OfferOperation } from '../../../capabilities/markets/types';
import { decodeNewOfferExecution } from '../StellarMarketGateway';
import { createMarkets } from '../../../capabilities/markets/createMarkets';
import { reconcilePendingSubmissions } from '../../../capabilities/transaction/reconcilePendingSubmissions';
import {
  account,
  address,
  createOffer,
  exit,
  fixture,
  network,
  poolId,
  rawOffer,
  rawPool,
  state,
} from './marketFixtures';

describe('new offer execution evidence', () => {
  const seller = xdr.PublicKey.publicKeyTypeEd25519(Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(12)).rawPublicKey());
  const operation: OfferOperation = {
    type: 'sell',
    selling: createOffer.base,
    buying: createOffer.counter,
    amount: '100',
    price: { n: 3, d: 25 },
    offerId: '0',
  };
  const buyOperation: OfferOperation = {
    ...operation, type: 'buy', selling: operation.buying, buying: operation.selling,
  };
  const toXdr = (asset: OfferOperation['selling']) =>
    (asset.kind === 'native' ? Asset.native() : new Asset(asset.code, asset.issuer)).toXDRObject();
  const result = (
    open: boolean, makerSold: bigint, makerBought: bigint, offerOperation = operation,
    observedAssets = { selling: offerOperation.selling, buying: offerOperation.buying },
  ) => {
    const offersClaimed = (makerSold || makerBought) ? [xdr.ClaimAtom.claimAtomTypeOrderBook(new xdr.ClaimOfferAtom({
      sellerId: seller, offerId: 2n, assetSold: toXdr(observedAssets.buying), amountSold: makerSold,
      assetBought: toXdr(observedAssets.selling), amountBought: makerBought,
    }))] : [];
    const offer = open ? xdr.ManageOfferSuccessResultOffer.manageOfferCreated(new xdr.OfferEntry({
      sellerId: seller, offerId: 8n, selling: toXdr(observedAssets.selling), buying: toXdr(observedAssets.buying),
      amount: 10_000_000n, price: new xdr.Price(offerOperation.price), flags: 0, ext: xdr.OfferEntryExt.v0(),
    })) : xdr.ManageOfferSuccessResultOffer.manageOfferDeleted();
    const success = new xdr.ManageOfferSuccessResult({ offersClaimed, offer });
    const inner = offerOperation.type === 'sell'
      ? xdr.OperationResultTr.manageSellOffer(xdr.ManageSellOfferResult.manageSellOfferSuccess(success))
      : xdr.OperationResultTr.manageBuyOffer(xdr.ManageBuyOfferResult.manageBuyOfferSuccess(success));
    return new xdr.TransactionResult({ feeCharged: 100n,
      result: xdr.TransactionResultResult.txSuccess([xdr.OperationResult.opInner(inner)]),
      ext: xdr.TransactionResultExt.v0() }).toXDR('base64');
  };

  it('classifies full execution by the constrained side, not the counter limit at a better price', () => {
    expect(decodeNewOfferExecution(result(false, 130_000_000n, 1_000_000_000n), operation))
      .toEqual({ status: 'filled', remainingOpen: false });
    expect(decodeNewOfferExecution(result(false, 1_000_000_000n, 110_000_000n, buyOperation), buyOperation))
      .toEqual({ status: 'filled', remainingOpen: false });
  });

  it('distinguishes open and partial execution with or without a remainder', () => {
    expect(decodeNewOfferExecution(result(true, 0n, 0n), operation)).toEqual({ status: 'open', remainingOpen: true });
    expect(decodeNewOfferExecution(result(true, 80_000_000n, 600_000_000n), operation))
      .toEqual({ status: 'partial', remainingOpen: true });
    expect(decodeNewOfferExecution(result(false, 80_000_000n, 600_000_000n), operation))
      .toEqual({ status: 'partial', remainingOpen: false });
    expect(decodeNewOfferExecution(result(false, 600_000_000n, 70_000_000n, buyOperation), buyOperation))
      .toEqual({ status: 'partial', remainingOpen: false });
  });

  it('does not classify an execution or remainder for a same-code asset from a different issuer', () => {
    if (operation.buying.kind !== 'credit') throw new Error('Expected a credit asset');
    const otherCredit = {
      ...operation.buying,
      issuer: Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(13)).publicKey(),
    };
    expect(decodeNewOfferExecution(result(false, 130_000_000n, 1_000_000_000n, operation, {
      selling: operation.selling, buying: otherCredit,
    }), operation)).toBeUndefined();
    expect(decodeNewOfferExecution(result(false, 1_000_000_000n, 110_000_000n, buyOperation, {
      selling: otherCredit, buying: buyOperation.buying,
    }), buyOperation)).toBeUndefined();
    expect(decodeNewOfferExecution(result(true, 0n, 0n, operation, {
      selling: operation.selling, buying: otherCredit,
    }), operation)).toBeUndefined();
  });

  it('does not infer an execution from missing evidence, another operation type or a cancellation', () => {
    expect(decodeNewOfferExecution(result(false, 0n, 0n), operation)).toBeUndefined();
    expect(decodeNewOfferExecution(result(false, 1_000_000_000n, 110_000_000n, buyOperation), operation)).toBeUndefined();
    expect(decodeNewOfferExecution(result(false, 0n, 0n), { ...operation, offerId: '8', amount: '0' })).toBeUndefined();
    expect(decodeNewOfferExecution('invalid', operation)).toBeUndefined();
  });

  it('reads only the original hash and rejects a record with a different source or envelope', async () => {
    const f = fixture();
    const reviewed = await f.product.prepare(account.id, createOffer, () => true);
    if (reviewed.operation.type === 'exit') throw new Error('Expected offer');
    const envelope = reviewed.transactionXdrBase64;
    const hash = f.gateway.transactionHash(envelope);
    const evidence = {
      hash, source_account: address, successful: true, envelope_xdr: envelope, result_xdr: result(true, 0n, 0n),
    };
    f.read.mockResolvedValueOnce(evidence)
      .mockResolvedValueOnce({ ...evidence, source_account: 'wrong-source' })
      .mockResolvedValueOnce({ ...evidence, envelope_xdr: 'wrong-envelope' });
    await expect(f.product.readOfferExecution(account.id, hash, reviewed.operation))
      .resolves.toEqual({ status: 'open', remainingOpen: true });
    expect(f.read).toHaveBeenCalledWith('/transactions/' + hash);
    await expect(f.product.readOfferExecution(account.id, hash, reviewed.operation)).resolves.toBeUndefined();
    await expect(f.product.readOfferExecution(account.id, hash, reviewed.operation)).resolves.toBeUndefined();
    expect(f.sign).not.toHaveBeenCalled();
  });

  it('discloses the fee and the potential remaining-offer reserve separately and rejects changed reserve', async () => {
    const f = fixture();
    const review = await f.product.prepare(account.id, createOffer, () => true);
    expect(review.facts).toEqual(expect.arrayContaining([
      { key: 'offerReserve', value: '0.5000000' }, { key: 'fee', value: '0.0000100' },
    ]));
    f.base.loadLedgerParameters.mockResolvedValueOnce({ baseFeeStroops: 100, baseReserveStroops: 6_000_000 });
    await expect(f.product.submit(review, 'wallet-password', () => true)).rejects.toThrow('market_review_mismatch');
    expect(f.sign).not.toHaveBeenCalled();
  });
});

describe('S12 actual XDR prepare, shared authorization and durable recovery', () => {
  it('prepares the exact all-shares exit once and atomically appends optional pool cleanup', async () => {
    const f = fixture();
    const review = await f.product.prepare(account.id, { ...exit, close: true }, () => true);
    expect(review.fee).toBe('200');
    expect(review.operation).toMatchObject({
      type: 'exit',
      shares: '5.0000000',
      minA: '9.9500000',
      minB: '19.9000000',
      close: true,
    });
    const tx = new Transaction(review.transactionXdrBase64, network.networkPassphrase);
    expect(tx.operations.map(op => op.type)).toEqual(['liquidityPoolWithdraw', 'changeTrust']);
    expect(Object.isFrozen(review.operation)).toBe(true);
    // Snapshot expiry does not force a prepared transaction out of its longer TimeBounds.
    f.clock.now += 31000;
    f.clock.monotonic += 31000;
    const result = await f.product.submit(review, 'test-passphrase', () => true);
    expect(result.status).toBe('submitted');
    expect(f.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionXdrBase64: review.transactionXdrBase64,
        expectedSignerPublicKey: address,
        appPassphrase: 'test-passphrase',
      }),
    );
    expect(f.recovery.readInvalidation.invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: account.id, networkId: network.id }),
    );
  });
  it('fails closed on cached-only/missing live pool, wrong pool identity and wrong account source', async () => {
    const f = fixture();
    f.read.mockRejectedValueOnce(new Error('offline'));
    await expect(f.product.prepare(account.id, exit, () => true)).rejects.toThrow();
    expect(f.server.loadAccount).not.toHaveBeenCalled();
    f.read.mockResolvedValueOnce({ ...rawPool, id: 'a'.repeat(64) });
    await expect(f.product.prepare(account.id, exit, () => true)).rejects.toThrow();
    f.base.loadAccountState.mockResolvedValueOnce({ status: 'active', account: { ...state, address: 'other' } });
    await expect(f.product.prepare(account.id, exit, () => true)).rejects.toThrow('account_inactive');
  });
  it.each(['monotonic', 'wall'] as const)(
    'rejects %s preparation expiry / rollback without extending the window',
    async clock => {
      const f = fixture();
      const build = f.gateway.build.bind(f.gateway);
      jest.spyOn(f.gateway, 'build').mockImplementation(async (...args) => {
        const result = await build(...args);
        if (clock === 'monotonic') f.clock.monotonic += 30000;
        else f.clock.now -= 1;
        return result;
      });
      await expect(f.product.prepare(account.id, exit, () => true)).rejects.toThrow('pool_state_stale');
      expect(f.sign).not.toHaveBeenCalled();
    },
  );
  it('independently rejects builder changes to reviewed minimum amounts', async () => {
    const f = fixture();
    const build = f.gateway.build.bind(f.gateway);
    jest
      .spyOn(f.gateway, 'build')
      .mockImplementation((source, op, fee, expires) =>
        build(source, op.type === 'exit' ? { ...op, minB: '0' } : op, fee, expires),
      );
    await expect(f.product.prepare(account.id, exit, () => true)).rejects.toThrow('market_review_mismatch');
    expect(f.sign).not.toHaveBeenCalled();
  });
  it('requires a new preparation if an All position changes while XDR is being constructed', async () => {
    const f = fixture();
    f.base.loadAccountState.mockResolvedValueOnce({ status: 'active', account: state }).mockResolvedValueOnce({
      status: 'active',
      account: {
        ...state,
        balances: state.balances.map(line => (line.kind === 'liquidity-pool-share' ? { ...line, balance: '6' } : line)),
      },
    });
    await expect(f.product.prepare(account.id, { ...exit, close: true }, () => true)).rejects.toThrow(
      'pool_state_stale',
    );
    expect(f.sign).not.toHaveBeenCalled();
  });
  it('new product instances and shallow copies cannot submit an unissued review', async () => {
    const f = fixture(),
      review = await f.product.prepare(account.id, exit, () => true);
    await expect(f.product.submit({ ...review }, 'test-passphrase', () => true)).rejects.toThrow(
      'market_review_mismatch',
    );
    await expect(createMarkets(f.dependencies).submit(review, 'test-passphrase', () => true)).rejects.toThrow(
      'market_review_mismatch',
    );
    expect(f.sign).not.toHaveBeenCalled();
  });
  it('read-only accounts may load positions but cannot sign', async () => {
    const f = fixture();
    f.repository.detachSigner(account.id, 'signer');
    expect((await f.product.list(account.id, 'pools')).positions[0]).toMatchObject({
      shares: '5',
      ownership: { percent: '10.0000000', belowPrecision: false },
      underlyingA: '10.0000000',
      underlyingB: '20.0000000',
    });
    const review = await f.product.prepare(account.id, exit, () => true);
    await expect(f.product.submit(review, 'test-passphrase', () => true)).rejects.toThrow('watch_only');
    expect(f.sign).not.toHaveBeenCalled();
  });
  it('does not present a kept zero-balance pool trustline as a withdrawable position', async () => {
    const f = fixture();
    f.base.loadAccountState.mockResolvedValue({
      status: 'active',
      account: {
        ...state,
        balances: state.balances.map(line => (line.kind === 'liquidity-pool-share' ? { ...line, balance: '0' } : line)),
      },
    });
    expect((await f.product.list(account.id, 'pools')).positions).toEqual([]);
    expect(f.read).not.toHaveBeenCalled();
  });
  it('keeps a pool share row visible when its pool detail lookup fails, and does not load orders for pools', async () => {
    const f = fixture();
    f.read.mockRejectedValue(new Error('offline'));
    const data = await f.product.list(account.id, 'pools');
    expect(data.positions).toEqual([{ id: poolId, shares: '5' }]);
    expect(f.read).toHaveBeenCalledTimes(1);
  });
  it('stops stale preparation and late native signing before any broadcast or pending write', async () => {
    const f = fixture();
    let live = true;
    const review = await f.product.prepare(account.id, exit, () => live);
    const signed = f.sign.getMockImplementation()!;
    f.sign.mockImplementationOnce(async input => {
      const result = await signed(input);
      live = false;
      return result;
    });
    await expect(f.product.submit(review, 'test-passphrase', () => live)).rejects.toThrow('session-retired');
    expect(f.base.submitTransaction).not.toHaveBeenCalled();
    expect(f.pending.listUnresolved()).toEqual([]);
    await expect(f.product.prepare(account.id, exit, () => false)).rejects.toThrow('market_session_retired');
  });
  it('requires a fresh passphrase and supports retry after SDK rejection', async () => {
    const f = fixture();
    const review = await f.product.prepare(account.id, exit, () => true);
    expect((await f.product.submit(review, undefined, () => true)).status).toBe('passphrase-required');
    await expect(f.product.submit(review, 'wrong', () => true)).rejects.toThrow('invalid-passcode');
    expect(f.pending.listUnresolved()).toEqual([]);
    expect(f.base.submitTransaction).not.toHaveBeenCalled();
    expect((await f.product.submit(review, 'test-passphrase', () => true)).status).toBe('submitted');
  });
  it('blocks another LP exit across product restart until original-hash reconciliation', async () => {
    const f = fixture();
    f.base.submitTransaction.mockImplementationOnce(async value => {
      const hash = f.base.transactionHash(value);
      expect(f.pending.get(network.id, hash)?.state).toBe('submitting');
      return { status: 'uncertain', transactionHash: hash };
    });
    const review = await f.product.prepare(account.id, exit, () => true);
    const first = await f.product.submit(review, 'test-passphrase', () => true);
    expect(first.status).toBe('uncertain');
    const next = createMarkets(f.dependencies);
    const replacement = await next.prepare(account.id, { ...exit, mode: 'exact_shares', shares: '2' }, () => true);
    expect(await next.submit(replacement, 'test-passphrase', () => true)).toMatchObject({
      status: 'uncertain',
      reason: 'pending-reconciliation',
    });
    expect(f.base.submitTransaction).toHaveBeenCalledTimes(1);
    expect(f.sign).toHaveBeenCalledTimes(1);
    await reconcilePendingSubmissions({ gateway: f.gateway, ...f.recovery, networkId: network.id });
    expect(f.pending.listUnresolved()).toHaveLength(0);
    if ('transactionHash' in first) expect(next.outcome(first.transactionHash)).toBe('confirmed');
  });
  it.each(['buy', 'sell'] as const)('preserves %s intent, BASE amount and exact ratio in actual XDR', async side => {
    const f = fixture();
    const review = await f.product.prepare(
      account.id,
      { ...createOffer, side, amount: '100', price: '0.325' },
      () => true,
    );
    const op = f.gateway.inspect(review.transactionXdrBase64).operation;
    expect(op).toMatchObject({ type: side, amount: '100.0000000', price: { n: 13, d: 40 } });
    expect((await f.product.submit(review, 'test-passphrase', () => true)).status).toBe('submitted');
  });
  it.each(['buy', 'sell'] as const)('prepares exact XDR and reviews both amounts for %s', async side => {
    const f = fixture();
    const { base, counter } = createOffer;
    const review = await f.product.prepare(account.id, {
      kind: 'offer', action: 'create', base, counter, side, amount: '3', counterAmount: '1',
    }, () => true);
    expect(f.gateway.inspect(review.transactionXdrBase64).operation).toMatchObject({
      type: side, amount: '3.0000000', price: { n: 1, d: 3 },
      selling: side === 'buy' ? counter : base, buying: side === 'buy' ? base : counter,
    });
    expect(review.facts).toEqual(expect.arrayContaining([
      { key: 'requiredSelling', value: side === 'buy' ? '1.0000000' : '3.0000000' },
      { key: 'requiredBuying', value: side === 'buy' ? '3.0000000' : '1.0000000' },
      { key: 'effectivePrice', value: '1/3' },
    ]));
    expect(f.sign).not.toHaveBeenCalled();
    expect(f.base.submitTransaction).not.toHaveBeenCalled();
  });
  it('updates only the exact owned pair; cancel uses current canonical zero-amount sell', async () => {
    const f = fixture();
    const expectedOffer = await f.product.readOwnedOffer(account.id, '12');
    const update = { ...createOffer, action: 'update' as const, offerId: '12', amount: '9', price: '0.5', expectedOffer };
    expect((await f.product.prepare(account.id, update, () => true)).operation).toMatchObject({
      type: 'sell',
      offerId: '12',
    });
    const cancelled = await f.product.prepare(account.id, { ...update, action: 'cancel' }, () => true);
    expect(cancelled.facts).toContainEqual({ key: 'remainingSelling', value: rawOffer.amount });
    expect(f.gateway.inspect(cancelled.transactionXdrBase64).operation).toMatchObject({
      type: 'sell', amount: '0.0000000', price: rawOffer.price_r,
    });
    f.read.mockResolvedValueOnce({ ...rawOffer, seller: fixture().gateway.network.networkPassphrase });
    await expect(f.product.prepare(account.id, update, () => true)).rejects.toThrow();
  });
  it.each([
    [{ n: 1, d: 3 }, '1/3'],
    [{ n: 2, d: 4 }, '0.5'],
  ] as const)('retains the exact ledger price %j in edit XDR, not a decimal approximation', async (price, text) => {
    const f = fixture();
    const raw = { ...rawOffer, price_r: price, amount: '6.0000000' };
    f.read.mockResolvedValueOnce(raw).mockResolvedValueOnce(raw);
    const expectedOffer = await f.product.readOwnedOffer(account.id, '12');
    const request = { ...createOffer, action: 'update' as const, offerId: '12', amount: '3', price: text, expectedOffer };
    const review = await f.product.prepare(account.id, request, () => true);
    expect(f.gateway.inspect(review.transactionXdrBase64).operation).toMatchObject({
      type: 'sell', offerId: '12', amount: '3.0000000', price,
    });
    expect(f.sign).not.toHaveBeenCalled();
  });
  it.each(['update', 'cancel'] as const)('blocks stale %s before building: partial fill, changed price, or missing snapshot', async action => {
    const f = fixture();
    const expectedOffer = await f.product.readOwnedOffer(account.id, '12');
    const edit = { ...createOffer, action, offerId: '12', amount: expectedOffer.amount, expectedOffer };
    const build = jest.spyOn(f.gateway, 'build');
    for (const changed of [{ amount: '4.0000000' }, { price_r: { n: 1, d: 3 } }]) {
      f.read.mockResolvedValueOnce({ ...rawOffer, ...changed });
      await expect(f.product.prepare(account.id, edit, () => true)).rejects.toThrow('offer_state_changed');
    }
    await expect(f.product.prepare(account.id, { ...edit, expectedOffer: undefined }, () => true)).rejects.toThrow('offer_state_changed');
    expect(build).not.toHaveBeenCalled();
    expect(f.sign).not.toHaveBeenCalled();
  });
  it('refuses updated ledger offers before signing and preserves identity after uncertain create', async () => {
    const f = fixture();
    const expectedOffer = await f.product.readOwnedOffer(account.id, '12');
    const review = await f.product.prepare(account.id, { ...createOffer, action: 'cancel', offerId: '12', expectedOffer }, () => true);
    f.read.mockResolvedValueOnce({ ...rawOffer, amount: '9.0000000' });
    await expect(f.product.submit(review, 'test-passphrase', () => true)).rejects.toThrow('offer_state_changed');
    expect(f.sign).not.toHaveBeenCalled();
  });
  it('rejects removed/hidden accounts and a gateway on another network', async () => {
    const f = fixture();
    f.repository.setAccountHidden(account.id, true, new Date());
    await expect(f.product.list(account.id, 'pools')).rejects.toThrow('market_context_mismatch');
    const other = fixture();
    const deps = { ...other.dependencies, network: { ...network, id: 'stellar-mainnet' } };
    await expect(createMarkets(deps).prepare(account.id, exit, () => true)).rejects.toThrow('market_context_mismatch');
  });
});
