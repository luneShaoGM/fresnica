import { StrKey } from '@stellar/stellar-sdk';

import type { DappCancellationSnapshot } from '../../capabilities/dapp-interaction/dappCancellationSnapshot';
import { object } from './horizonReadHttp';
import { mapHorizonOffer } from './StellarMarketGateway';
import { mapAccountState } from './StellarSdkGateway';

const MAX_LEDGER_SEQUENCE = 4_294_967_295;
const MAX_SNAPSHOT_AGE_MS = 30_000;
const MAX_FUTURE_SKEW_MS = 5_000;

function canonicalLedgerHeader(value: string | null): number {
  if (!value || !/^[1-9][0-9]{0,9}$/.test(value) || Number(value) > MAX_LEDGER_SEQUENCE) {
    throw new Error('dapp-cancellation-ledger-header-unavailable');
  }
  return Number(value);
}

export async function readHorizonDappCancellationSnapshot(
  endpoint: string,
  owner: string,
  ids: readonly string[],
  signal: AbortSignal,
  http: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<DappCancellationSnapshot> {
  if (
    signal.aborted ||
    !StrKey.isValidEd25519PublicKey(owner) ||
    ids.length < 2 ||
    ids.length > 10 ||
    ids.some(id => !/^[1-9][0-9]{0,18}$/.test(id)) ||
    new Set(ids).size !== ids.length
  )
    throw new Error('invalid-dapp-cancellation-snapshot-request');
  const pinned = new URL(endpoint);
  if (pinned.protocol !== 'https:' || pinned.username || pinned.password || pinned.search || pinned.hash) {
    throw new Error('invalid-dapp-cancellation-endpoint');
  }
  async function read(path: string, requireHeader: boolean) {
    const url = new URL(pinned.toString().replace(/\/$/, '') + path).toString();
    const response = await http(url, {
      signal,
      redirect: 'error',
      credentials: 'omit',
      // RN whatwg-fetch rewrites the URL for cache: 'no-store'. Use HTTP
      // request headers instead so the native response URL remains exact.
      headers: { 'Cache-Control': 'no-store, no-cache', Pragma: 'no-cache' },
    });
    const age = response.headers.get('Age');
    if (signal.aborted || !response.ok || response.redirected || response.url !== url || (age !== null && age !== '0'))
      throw new Error('dapp-cancellation-snapshot-unavailable');
    const ledger = requireHeader ? canonicalLedgerHeader(response.headers.get('Latest-Ledger')) : undefined;
    const body: unknown = await response.json();
    if (signal.aborted) throw new Error('dapp-cancellation-snapshot-aborted');
    return { ledger, body };
  }
  // One simultaneous read set on one already selected, network-probed node generation.
  // Running across a ledger close is rejected, never repaired by combining retries.
  const [accountResponse, ledgerResponse, ...offers] = await Promise.all([
    read('/accounts/' + owner, true),
    read('/ledgers?limit=1&order=desc', false),
    ...ids.map(id => read('/offers/' + id, true)),
  ]);
  const latest = accountResponse.ledger;
  if (!latest || offers.some(offer => offer.ledger !== latest)) {
    throw new Error('dapp-cancellation-mixed-ledger');
  }

  // Ledgers are immutable. Horizon need not return a Latest-Ledger header
  // on this endpoint: bind fee/reserve and UTC close time to the record sequence.
  const records = object(object(ledgerResponse.body)._embedded).records;
  if (!Array.isArray(records) || records.length !== 1) throw new Error('dapp-cancellation-ledger-unavailable');
  const { sequence, base_fee_in_stroops, base_reserve_in_stroops, closed_at } = object(records[0]);
  const closed =
    typeof closed_at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(closed_at)
      ? Date.parse(closed_at)
      : Number.NaN;
  const age = now() - closed;
  if (
    sequence !== latest ||
    typeof base_fee_in_stroops !== 'number' ||
    !Number.isSafeInteger(base_fee_in_stroops) ||
    base_fee_in_stroops <= 0 ||
    typeof base_reserve_in_stroops !== 'number' ||
    !Number.isSafeInteger(base_reserve_in_stroops) ||
    base_reserve_in_stroops <= 0 ||
    !Number.isFinite(age) ||
    age < -MAX_FUTURE_SKEW_MS ||
    age > MAX_SNAPSHOT_AGE_MS
  )
    throw new Error('dapp-cancellation-ledger-unavailable');

  const raw = object(accountResponse.body);
  if (signal.aborted || raw.account_id !== owner || !Array.isArray(raw.balances)) {
    throw new Error('dapp-cancellation-owner-mismatch');
  }
  const account = mapAccountState(raw as unknown as Parameters<typeof mapAccountState>[0]);
  const projected = offers.map(({ body }, index) => {
    const offer = mapHorizonOffer(body);
    if (offer.id !== ids[index] || offer.seller !== owner) throw new Error('dapp-cancellation-offer-mismatch');
    return offer;
  });
  return {
    latestLedger: latest,
    owner: account,
    parameters: { baseFeeStroops: base_fee_in_stroops, baseReserveStroops: base_reserve_in_stroops },
    offers: projected,
  };
}
