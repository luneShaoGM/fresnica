import type { AccountRecord } from '../../../capabilities/account/types';
import { loadPathPaymentQuotes } from '../../../capabilities/path-payment/loadPathPaymentQuotes';
import { preparePathPayment } from '../../../capabilities/path-payment/preparePathPayment';
import type { PathPaymentQuote, PreparedPathPaymentReview } from '../../../capabilities/path-payment/types';
import {
  loadSwapPreviewAssets,
  loadActionsSwapSources,
  loadSwapSourceSpendable,
  requestSwapPreviewQuotes,
  prepareSwapPreviewReview,
} from '../swapPreviewProductFlow';

jest.mock('../../../capabilities/path-payment/loadPathPaymentQuotes');
jest.mock('../../../capabilities/path-payment/preparePathPayment');

const network = Object.freeze({ id: 'stellar-testnet', networkPassphrase: 'Test SDF Network ; September 2015' });
const XLM = { kind: 'native' as const };
const USD = { kind: 'credit' as const, code: 'USDC', issuer: 'GISSUER' };
const account: AccountRecord = Object.freeze({
  id: 'a',
  address: 'GSOURCE',
  networkId: network.id,
  identityKind: 'classic',
  hidden: false,
  label: 'Main',
  sortOrder: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});
const quote: PathPaymentQuote = Object.freeze({
  request: {
    network,
    source: account.address,
    destination: account.address,
    sourceAsset: XLM,
    destinationAsset: USD,
    mode: 'strict_send' as const,
    fixedAmount: '5.0000000',
  },
  sourceAmount: '5.0000000',
  destinationAmount: '9.0000000',
  path: [],
  quotedAtUnixMs: 100,
  quotedAtMonotonicMs: 100,
  expiresAtUnixMs: 30100,
});
const review = { quote, transactionXdrBase64: 'unsigned' } as PreparedPathPaymentReview;

function fixture() {
  const loadAccountBalances = jest.fn(async () => ({
    status: 'active' as const,
    address: account.address,
    balances: [
      { kind: 'native' as const, balance: '20.0000000' },
      { kind: 'credit' as const, code: 'USDC', issuer: 'GISSUER', balance: '9.0000000', limit: '100' },
    ],
  }));
  const loadLedgerParameters = jest.fn(async () => ({ baseFeeStroops: 100, baseReserveStroops: 5000000 }));
  const loadAccountState = jest.fn(async () => ({
    status: 'active' as const,
    account: {
      address: account.address,
      subentryCount: 2,
      numSponsoring: 1,
      numSponsored: 1,
      flags: { authRequired: false, authClawbackEnabled: false },
      balances: [
        { kind: 'native' as const, balance: '20', sellingLiabilities: '1' },
        {
          kind: 'credit' as const,
          balance: '8',
          buyingLiabilities: '0',
          sellingLiabilities: '3.125',
          code: USD.code,
          issuer: USD.issuer,
          isAuthorized: true,
          isAuthorizedToMaintainLiabilities: true,
          isClawbackEnabled: false,
        },
      ],
    },
  }));
  const deps = {
    network,
    balance: { networkId: network.id, gateway: { loadAccountBalances } },
    quotes: {
      network,
      gateway: { network, loadStrictSendPaths: jest.fn(), loadStrictReceivePaths: jest.fn() },
      isClassicAccountAddress: jest.fn(() => true),
      nowUnixMs: () => 100,
      nowMonotonicMs: () => 100,
    },
    prepare: {
      preflight: {
        network,
        gateway: { network, loadLedgerParameters, loadAccountState },
        clock: { nowUnixMs: () => 100, nowMonotonicMs: () => 100 },
      },
      transactionGateway: { network },
    },
  };
  return { deps, loadAccountBalances, loadLedgerParameters, loadAccountState };
}

beforeEach(() => {
  jest.clearAllMocks();
  (loadPathPaymentQuotes as jest.Mock).mockResolvedValue([quote]);
  (preparePathPayment as jest.Mock).mockResolvedValue(review);
});

describe('Swap product read-only quote → prepare → exact-XDR review', () => {
  it('loads only current Classic account real balances, preserving full issuer identity', async () => {
    const { deps, loadAccountBalances } = fixture();
    const assets = await loadSwapPreviewAssets(deps as never, account, () => true);
    expect(assets).toEqual([
      { ...XLM, balance: '20.0000000' },
      { ...USD, balance: '9.0000000' },
    ]);
    expect(loadAccountBalances).toHaveBeenCalledWith(account.address);
  });

  it('retains full trustlines as pay candidates but marks them unavailable as receive defaults', async () => {
    const { deps, loadAccountBalances } = fixture();
    loadAccountBalances.mockResolvedValueOnce({
      status: 'active', address: account.address,
      balances: [
        { kind: 'native', balance: '10' },
        { ...USD, balance: '25', limit: '25' },
        { kind: 'credit', code: 'EUR', issuer: 'GOTHER', balance: '0', limit: '25' },
      ],
    });
    await expect(loadSwapPreviewAssets(deps as never, account, () => true)).resolves.toEqual([
      { ...XLM, balance: '10' },
      { ...USD, balance: '25', defaultReceiveUnavailable: true },
      { kind: 'credit', code: 'EUR', issuer: 'GOTHER', balance: '0' },
    ]);
  });

  it('blocks stale active account from revealing balances after awaited Horizon read', async () => {
    const { deps, loadAccountBalances } = fixture();
    let active = true;
    loadAccountBalances.mockImplementationOnce(async () => {
      active = false;
      return { status: 'active', address: account.address, balances: [] };
    });
    await expect(loadSwapPreviewAssets(deps as never, account, () => active)).rejects.toThrow('swap-session-stale');
  });

  it('projects the live account spendable with native fee/reserves and trustline liabilities', async () => {
    const { deps, loadAccountState, loadLedgerParameters } = fixture();
    await expect(loadSwapSourceSpendable(deps as never, account, XLM, () => true)).resolves.toBe('16.9999900');
    await expect(loadSwapSourceSpendable(deps as never, account, USD, () => true)).resolves.toBe('4.8750000');
    expect(loadAccountState).toHaveBeenCalledWith(account.address);
    expect(loadLedgerParameters).toHaveBeenCalledTimes(2);
  });

  it('rejects stale Max after a changed selection and refuses account/network mismatches', async () => {
    const { deps, loadAccountState } = fixture();
    let current = true;
    loadAccountState.mockImplementationOnce(async () => {
      current = false;
      return { status: 'inactive', address: account.address } as never;
    });
    await expect(loadSwapSourceSpendable(deps as never, account, XLM, () => current)).rejects.toThrow(
      'swap-session-stale',
    );
    await expect(
      loadSwapSourceSpendable(deps as never, { ...account, networkId: 'other' }, XLM, () => true),
    ).rejects.toThrow('swap-session-stale');
  });

  it('requests same-account strict-send quote and best path without changing user-selected fixed side', async () => {
    const { deps } = fixture();
    const result = await requestSwapPreviewQuotes(
      deps as never,
      account,
      { sourceAsset: XLM, destinationAsset: USD, mode: 'strict_send', fixedAmount: '5' },
      () => true,
    );
    expect(loadPathPaymentQuotes).toHaveBeenCalledWith(deps.quotes, {
      source: account.address,
      destination: account.address,
      network,
      sourceAsset: XLM,
      destinationAsset: USD,
      mode: 'strict_send',
      fixedAmount: '5',
    });
    expect(result.best).toBe(quote);
    expect(result.quotes).toEqual([quote]);
  });

  it.each(['strict_send', 'strict_receive'] as const)(
    'limits %s to direct quotes before selecting the best, without changing the quote request',
    async mode => {
      const { deps } = fixture();
      const draft = { sourceAsset: XLM, destinationAsset: USD, mode, fixedAmount: '5.0000000' };
      const direct = { ...quote, request: { ...quote.request, mode }, destinationAmount: '5.0000000' };
      const indirect = {
        ...direct,
        sourceAmount: mode === 'strict_receive' ? '4.0000000' : direct.sourceAmount,
        destinationAmount: mode === 'strict_send' ? '6.0000000' : direct.destinationAmount,
        path: [{ kind: 'credit' as const, code: 'EUR', issuer: 'GEURO' }],
      };
      const quotes = Object.freeze([direct, indirect]);
      jest.mocked(loadPathPaymentQuotes).mockResolvedValue(quotes);

      await expect(requestSwapPreviewQuotes(deps as never, account, draft, () => true)).resolves.toEqual({
        quotes,
        best: indirect,
      });
      await expect(
        requestSwapPreviewQuotes(deps as never, account, { ...draft, directOnly: true }, () => true),
      ).resolves.toEqual({ quotes: [direct], best: direct });
      expect(jest.mocked(loadPathPaymentQuotes).mock.calls[0]).toEqual(
        jest.mocked(loadPathPaymentQuotes).mock.calls[1],
      );
    },
  );

  it('never falls back to an indirect quote when direct-only is on', async () => {
    const { deps } = fixture();
    const draft = { sourceAsset: XLM, destinationAsset: USD, mode: 'strict_send' as const, fixedAmount: '5' };
    const indirect = { ...quote, path: [{ kind: 'credit' as const, code: 'EUR', issuer: 'GEURO' }] };
    jest.mocked(loadPathPaymentQuotes).mockResolvedValue([indirect]);
    await expect(
      requestSwapPreviewQuotes(deps as never, account, { ...draft, directOnly: true }, () => true),
    ).rejects.toThrow('swap-direct-route-unavailable');
    await expect(requestSwapPreviewQuotes(deps as never, account, draft, () => true)).resolves.toEqual({
      quotes: [indirect],
      best: indirect,
    });
  });

  it('drops quote results after route blur or selection change while Horizon loads', async () => {
    const { deps } = fixture();
    let active = true;
    (loadPathPaymentQuotes as jest.Mock).mockImplementationOnce(async () => {
      active = false;
      return [quote];
    });
    await expect(
      requestSwapPreviewQuotes(
        deps as never,
        account,
        { sourceAsset: XLM, destinationAsset: USD, mode: 'strict_send', fixedAmount: '5' },
        () => active,
      ),
    ).rejects.toThrow('swap-session-stale');
  });

  it('uses live network ledger fee and explicit slippage/time window for unchanged selected quote', async () => {
    const { deps, loadLedgerParameters } = fixture();
    const result = await prepareSwapPreviewReview(deps as never, account, quote, 100, () => true);
    expect(loadLedgerParameters).toHaveBeenCalledTimes(1);
    expect(preparePathPayment).toHaveBeenCalledWith(deps.prepare, account, quote, {
      slippageBps: 100,
      feeStroops: 100,
      transactionTimeoutSeconds: 180,
    });
    expect(result).toBe(review);
  });

  it('cannot prepare after account selection changes while loading the current ledger fee', async () => {
    const { deps, loadLedgerParameters } = fixture();
    let active = true;
    loadLedgerParameters.mockImplementationOnce(async () => {
      active = false;
      return { baseFeeStroops: 100, baseReserveStroops: 5000000 };
    });
    await expect(prepareSwapPreviewReview(deps as never, account, quote, 100, () => active)).rejects.toThrow(
      'swap-session-stale',
    );
    expect(preparePathPayment).not.toHaveBeenCalled();
  });

  it('discards constructed unsigned XDR if source account selection becomes stale while SDK awaits', async () => {
    const { deps } = fixture();
    let active = true;
    (preparePathPayment as jest.Mock).mockImplementationOnce(async () => {
      active = false;
      return review;
    });
    await expect(prepareSwapPreviewReview(deps as never, account, quote, 100, () => active)).rejects.toThrow(
      'swap-session-stale',
    );
  });

  it('rejects a network-mismatched/contract source before triggering quote or prepare I/O', async () => {
    const { deps } = fixture();
    await expect(
      requestSwapPreviewQuotes(
        deps as never,
        { ...account, networkId: 'mainnet' },
        { sourceAsset: XLM, destinationAsset: USD, mode: 'strict_send', fixedAmount: '5' },
        () => true,
      ),
    ).rejects.toThrow('swap-session-stale');
    expect(loadPathPaymentQuotes).not.toHaveBeenCalled();
    await expect(
      prepareSwapPreviewReview(deps as never, { ...account, identityKind: 'contract' }, quote, 100, () => true),
    ).rejects.toThrow('swap-session-stale');
    expect(preparePathPayment).not.toHaveBeenCalled();
  });
});

describe('A5 live Actions source choices', () => {
  it('uses current reserve/liabilities/fees, not display balances, and never quotes/prepares', async () => {
    const { deps, loadAccountState, loadLedgerParameters } = fixture();
    await expect(loadActionsSwapSources(deps as never, account, () => true)).resolves.toEqual([
      { asset: XLM, spendable: '16.9999900' },
      { asset: USD, spendable: '4.8750000' },
    ]);
    expect(loadAccountState).toHaveBeenCalledTimes(1);
    expect(loadLedgerParameters).toHaveBeenCalledTimes(1);
    expect(loadPathPaymentQuotes).not.toHaveBeenCalled();
    expect(preparePathPayment).not.toHaveBeenCalled();
  });

  it('distinguishes one funded source, no funded source, unauthorized and issuer-source balances', async () => {
    const { deps, loadAccountState, loadAccountBalances } = fixture();
    const original = await loadAccountState();
    loadAccountState.mockClear();
    const state = (native: string, authorized = true) => ({
      ...original,
      account: {
        ...original.account,
        balances: original.account.balances.map(line =>
          line.kind === 'native' ? { ...line, balance: native } : { ...line, isAuthorized: authorized },
        ),
      },
    });
    loadAccountState.mockResolvedValueOnce(state('3.0000100'));
    await expect(loadActionsSwapSources(deps as never, account, () => true)).resolves.toEqual([
      { asset: USD, spendable: '4.8750000' },
    ]);
    loadAccountState.mockResolvedValueOnce(state('3'));
    await expect(loadActionsSwapSources(deps as never, account, () => true)).resolves.toEqual([]);
    loadAccountState.mockResolvedValueOnce(state('20', false));
    await expect(loadActionsSwapSources(deps as never, account, () => true)).resolves.toEqual([
      { asset: XLM, spendable: '16.9999900' },
    ]);
    const display = await loadAccountBalances();
    loadAccountBalances.mockResolvedValueOnce({
      ...display,
      balances: display.balances.map(line => (line.kind === 'credit' ? { ...line, issuer: account.address } : line)),
    });
    loadAccountState.mockResolvedValueOnce({
      ...original,
      account: {
        ...original.account,
        balances: original.account.balances.map(line =>
          line.kind === 'credit' ? { ...line, issuer: account.address } : line,
        ),
      },
    });
    await expect(loadActionsSwapSources(deps as never, account, () => true)).resolves.toEqual([
      { asset: XLM, spendable: '16.9999900' },
    ]);
  });

  it('rejects a vanished Receive asset or changed issuer in the current account snapshot', async () => {
    const { deps, loadAccountState, loadLedgerParameters } = fixture();
    const original = await loadAccountState();
    for (const balances of [
      original.account.balances.filter(line => line.kind === 'native'),
      original.account.balances.map(line => (line.kind === 'credit' ? { ...line, issuer: 'GOTHER' } : line)),
    ]) {
      loadAccountState.mockResolvedValueOnce({ ...original, account: { ...original.account, balances } });
      await expect(loadActionsSwapSources(deps as never, account, () => true)).rejects.toThrow(
        'swap-assets-unavailable',
      );
    }
    expect(loadLedgerParameters).not.toHaveBeenCalled();
    expect(loadPathPaymentQuotes).not.toHaveBeenCalled();
    expect(preparePathPayment).not.toHaveBeenCalled();
  });

  it('drops late results after a selection change and does not turn malformed ledger data into zero', async () => {
    const { deps, loadLedgerParameters } = fixture();
    let current = true;
    loadLedgerParameters.mockImplementationOnce(async () => {
      current = false;
      return { baseFeeStroops: 100, baseReserveStroops: 5000000 };
    });
    await expect(loadActionsSwapSources(deps as never, account, () => current)).rejects.toThrow('swap-session-stale');
    current = true;
    loadLedgerParameters.mockResolvedValueOnce({ baseFeeStroops: NaN, baseReserveStroops: 5000000 });
    await expect(loadActionsSwapSources(deps as never, account, () => current)).rejects.toThrow();
  });
});
