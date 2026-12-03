import type { AccountRecord } from '../../capabilities/account/types';
import { recheckRequestPayer, resolveRequestPayers } from '../../capabilities/request/requestPayers';
import { parseRequestDeepLink, resolveRequestDeepLink } from '../requestDeepLinkRouting';

const network = {
  id: 'stellar-testnet',
  networkPassphrase: 'Test SDF Network ; September 2015',
};
const destination = `G${'A'.repeat(55)}`;
const sourceAddress = `G${'B'.repeat(55)}`;
const issuer = `G${'C'.repeat(55)}`;
const alternateAddress = `G${'E'.repeat(55)}`;
const wrongIssuer = `G${'D'.repeat(55)}`;

function account(overrides: Partial<AccountRecord> = {}): AccountRecord {
  const now = new Date('2026-09-24T00:00:00.000Z');
  return {
    id: 'account-a',
    address: sourceAddress,
    identityKind: 'classic',
    networkId: network.id,
    label: 'Wallet',
    sortOrder: 0,
    hidden: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const dependencies = {
  network,
  gateway: {
    isClassicAccountAddress: (value: string) => /^G[A-Z0-9]{55}$/.test(value),
  },
};

function sourceEligibilityDependencies(
  trustlines: ReadonlyArray<
    Readonly<{
      code: string;
      issuer: string;
      balance: string;
      sellingLiabilities?: string;
      isAuthorized?: boolean;
    }>
  >,
) {
  return {
    network,
    gateway: {
      isClassicAccountAddress: dependencies.gateway.isClassicAccountAddress,
      loadAccountState: jest.fn(async (address: string) => ({
        status: 'active' as const,
        account: {
          address,
          subentryCount: trustlines.length,
          numSponsoring: 0,
          numSponsored: 0,
          flags: { authRequired: false, authClawbackEnabled: false },
          balances: [
            { kind: 'native' as const, balance: '100', sellingLiabilities: '0' },
            ...trustlines.map(trustline => ({
              kind: 'credit' as const,
              balance: trustline.balance,
              buyingLiabilities: '0',
              sellingLiabilities: trustline.sellingLiabilities ?? '0',
              code: trustline.code,
              issuer: trustline.issuer,
              limit: '1000',
              isAuthorized: trustline.isAuthorized ?? true,
              isAuthorizedToMaintainLiabilities: false,
              isClawbackEnabled: false,
            })),
          ],
        },
      })),
      loadLedgerParameters: jest.fn(async () => ({ baseReserveStroops: 5_000_000, baseFeeStroops: 100 })),
    },
  };
}

function parseIssuedDeepLink() {
  return parseRequestDeepLink(
    dependencies as never,
    `web+stellar:pay?destination=${destination}&amount=2&asset_code=USD&asset_issuer=${issuer}&network_passphrase=${encodeURIComponent(network.networkPassphrase)}`,
  );
}

describe('request deep-link routing', () => {
  it('uses the canonical parser and exposes all verified choices without choosing one', async () => {
    const parsed = parseRequestDeepLink(
      dependencies as never,
      `web+stellar:pay?destination=${destination}&amount=1&network_passphrase=${encodeURIComponent(network.networkPassphrase)}`,
    );
    const canSign = jest.fn(() => true);

    expect(parsed.diagnostics).toEqual({
      carrier: 'deep-link',
      outcome: 'accepted',
      category: 'payment-request',
    });
    expect(
      await resolveRequestDeepLink(
        sourceEligibilityDependencies([]) as never,
        parsed,
        [account({ id: 'account-b', address: alternateAddress, sortOrder: 1 }), account()],
        canSign,
      ),
    ).toMatchObject({
      kind: 'ready',
      payers: [{ id: 'account-a', address: sourceAddress }, { id: 'account-b', address: alternateAddress }],
      intent: { destination, amount: '1' },
    });
    expect(canSign).toHaveBeenCalledTimes(2);
  });

  it('accepts an issued asset only after authoritative source preflight proves the exact asset and amount', async () => {
    const eligibility = sourceEligibilityDependencies([{ code: 'USD', issuer, balance: '5', sellingLiabilities: '1' }]);

    expect(
      await resolveRequestDeepLink(eligibility as never, parseIssuedDeepLink(), [account()], () => true),
    ).toMatchObject({
      kind: 'ready',
      payers: [{ id: 'account-a', address: sourceAddress }],
      intent: { amount: '2', asset: { kind: 'credit', code: 'USD', issuer } },
    });
    expect(eligibility.gateway.loadAccountState).toHaveBeenCalledWith(sourceAddress);
    expect(eligibility.gateway.loadLedgerParameters).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['missing trustline', []],
    ['same code with the wrong issuer', [{ code: 'USD', issuer: wrongIssuer, balance: '5' }]],
    ['insufficient available balance', [{ code: 'USD', issuer, balance: '5', sellingLiabilities: '4' }]],
    ['unauthorized trustline', [{ code: 'USD', issuer, balance: '5', isAuthorized: false }]],
  ])('fails closed for an issued asset with %s', async (_name, trustlines) => {
    const eligibility = sourceEligibilityDependencies(trustlines);

    expect(
      await resolveRequestDeepLink(eligibility as never, parseIssuedDeepLink(), [account()], () => true),
    ).toEqual({ kind: 'blocked', reason: 'account-ineligible' });
  });

  it('fails closed on a network mismatch without choosing another account', async () => {
    const parsed = parseRequestDeepLink(dependencies as never, `web+stellar:pay?destination=${destination}`);

    expect(parsed.result).toMatchObject({ status: 'rejected', reason: 'network-mismatch' });
    expect(await resolveRequestDeepLink(dependencies as never, parsed, [account()], () => true)).toEqual({
      kind: 'blocked',
      reason: 'network-mismatch',
    });
  });

  it('keeps unsupported SEP-7 operations distinguishable', async () => {
    const parsed = parseRequestDeepLink(dependencies as never, 'web+stellar:tx?xdr=AAAA');

    expect(await resolveRequestDeepLink(dependencies as never, parsed, [account()], () => true)).toEqual({
      kind: 'blocked',
      reason: 'unsupported',
    });
  });

  it('offers an eligible alternative even if the default is watch-only, without choosing it', async () => {
    const parsed = parseIssuedDeepLink();
    if (parsed.result.status !== 'accepted') throw new Error('fixture');
    const wallet = sourceEligibilityDependencies([{ code: 'USD', issuer, balance: '5' }]);
    const result = await resolveRequestDeepLink(
      wallet as never,
      parsed,
      [account({ id: 'watch-only' }), account({ id: 'signing', address: alternateAddress, sortOrder: 1 })],
      id => id !== 'watch-only',
    );
    expect(result).toEqual({
      kind: 'ready',
      payers: [{ id: 'signing', address: alternateAddress, label: 'Wallet' }],
      incomplete: false,
      intent: parsed.result.intent,
    });
    expect(wallet.gateway.loadAccountState).toHaveBeenCalledTimes(1);
    expect(wallet.gateway.loadAccountState).toHaveBeenCalledWith(alternateAddress);
  });

  it('uses the same wallet-wide selection for scans and distinguishes missing wallets from an unavailable node', async () => {
    const parsed = parseIssuedDeepLink();
    if (parsed.result.status !== 'accepted') throw new Error('fixture');
    const wallet = sourceEligibilityDependencies([{ code: 'USD', issuer, balance: '5' }]);
    const { intent } = parsed.result;
    const other = account({ id: 'alternate', address: alternateAddress, sortOrder: 1 });
    await expect(resolveRequestPayers(wallet as never, intent, [
      account({ hidden: true }), account({ networkId: 'other' }), account({ identityKind: 'contract' }),
    ], () => true)).resolves.toEqual({ kind: 'blocked', reason: 'no-account' });
    expect(wallet.gateway.loadAccountState).not.toHaveBeenCalled();
    await expect(resolveRequestPayers(wallet as never, intent, [account()], () => false))
      .resolves.toEqual({ kind: 'blocked', reason: 'account-ineligible' });
    wallet.gateway.loadAccountState.mockRejectedValueOnce(new Error('offline'));
    await expect(resolveRequestPayers(wallet as never, intent, [account()], () => true))
      .resolves.toEqual({ kind: 'blocked', reason: 'lookup-failed' });
    wallet.gateway.loadAccountState.mockRejectedValueOnce(new Error('timed out'));
    await expect(resolveRequestPayers(wallet as never, intent, [account(), other], () => true))
      .resolves.toEqual({
        kind: 'ready', payers: [{ id: other.id, address: other.address, label: other.label }], incomplete: true,
      });
    await expect(resolveRequestPayers(wallet as never, { ...intent, networkPassphrase: 'different network' }, [account()], () => true))
      .resolves.toEqual({ kind: 'blocked', reason: 'no-account' });
  });

  it('does not offer an XLM payer without native balance above reserve and fees', async () => {
    const parsed = parseRequestDeepLink(dependencies as never, `web+stellar:pay?destination=${destination}&amount=100&network_passphrase=${encodeURIComponent(network.networkPassphrase)}`);
    const wallet = sourceEligibilityDependencies([]);
    await expect(resolveRequestDeepLink(wallet as never, parsed, [account()], () => true))
      .resolves.toEqual({ kind: 'blocked', reason: 'account-ineligible' });
  });

  it('rechecks the chosen account and refuses a hidden, replaced, or retired source', async () => {
    const parsed = parseIssuedDeepLink();
    if (parsed.result.status !== 'accepted') throw new Error('fixture');
    const wallet = sourceEligibilityDependencies([{ code: 'USD', issuer, balance: '5' }]);
    const source = account();
    const selection = { id: source.id, address: source.address, label: source.label };
    const repository = {
      getAccount: jest.fn().mockReturnValue(source),
      listSignersForAccount: jest.fn().mockReturnValue([{ kind: 'protected-software', envelopeJson: 'fixture' }]),
    };
    const deps = { ...wallet, repository } as never;
    await expect(recheckRequestPayer(deps, parsed.result.intent, selection, () => true))
      .resolves.toEqual({ kind: 'ready', account: source });
    repository.getAccount.mockReturnValueOnce(source).mockReturnValueOnce({ ...source, hidden: true });
    await expect(recheckRequestPayer(deps, parsed.result.intent, selection, () => true))
      .resolves.toEqual({ kind: 'blocked', reason: 'account-ineligible' });
    repository.getAccount.mockReturnValueOnce({ ...source, address: alternateAddress });
    await expect(recheckRequestPayer(deps, parsed.result.intent, selection, () => true))
      .resolves.toEqual({ kind: 'blocked', reason: 'account-ineligible' });
    repository.listSignersForAccount.mockReturnValueOnce([]);
    await expect(recheckRequestPayer(deps, parsed.result.intent, selection, () => true))
      .resolves.toEqual({ kind: 'blocked', reason: 'account-ineligible' });
    let active = true;
    const originalLookup = wallet.gateway.loadAccountState.getMockImplementation()!;
    wallet.gateway.loadAccountState.mockImplementationOnce(address => {
      active = false;
      return originalLookup(address);
    });
    await expect(recheckRequestPayer(deps, parsed.result.intent, selection, () => active)).resolves.toBeUndefined();
  });

  it('does not expose raw malformed content in stable routing output', async () => {
    const secret = `S${'A'.repeat(55)}`;
    const parsed = parseRequestDeepLink(dependencies as never, secret);
    const resolved = await resolveRequestDeepLink(dependencies as never, parsed, [account()], () => true);

    expect(JSON.stringify(parsed.diagnostics)).not.toContain(secret);
    expect(JSON.stringify(resolved)).not.toContain(secret);
    expect(resolved).toEqual({ kind: 'blocked', reason: 'invalid' });
  });
});
