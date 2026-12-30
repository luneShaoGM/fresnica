import { pathAsset } from './pathPaymentHistory';
import { amount, stroops } from '../stellar/classicAmounts';
import type { HistoryOperationRecord } from './HistoryGateway';

export type OrderSnapshot = Readonly<{
  status: 'open' | 'partial' | 'filled' | 'cancelled' | 'replaced' | 'unknown';
  id?: string;
  sold?: string;
  received?: string;
  remainingSelling?: string;
}>;

// All quantities in this read-only projection are exact integer stroops.
// Result claims and later maker trades occupy disjoint operation intervals.
export type OfferEvidence = Readonly<{
  checkedAt?: number;
  operation: string;
  hash: string;
  owner: string;
  id?: string;
  sold: bigint;
  received: bigint;
  resting?: bigint;
  followup?: Readonly<{
    sold: bigint;
    received: bigint;
    ending?: 'cancelled' | 'replaced';
    liveSelling?: bigint;
  }>;
}>;

// Normalize the limit to buying units per selling unit. Integer division
// allows a fractional stroop to round down without floating-point drift.
export function meetsOfferLimit(record: HistoryOperationRecord, sold: bigint, received: bigint): boolean {
  const price = record.price;
  if (!price || price.n <= 0 || price.d <= 0 || sold < 0n || received < 0n) return false;
  if (!sold || !received) return sold === received;
  const buy = record.type === 'manage_buy_offer';
  const numerator = BigInt(buy ? price.d : price.n);
  const denominator = BigInt(buy ? price.n : price.d);
  return received >= sold * numerator / denominator;
}

export function resolveOffer(record: HistoryOperationRecord, quantity: string): OrderSnapshot | undefined {
  const proof = record.offerEvidence;
  if (!proof || proof.operation !== record.id || proof.hash !== record.transactionHash ||
      proof.owner !== record.sourceAccount || record.successful !== true) return undefined;
  try {
    const requested = stroops(quantity);
    if (!requested || (proof.id && !/^[1-9]\d{0,18}$/.test(proof.id))) return undefined;
    if (record.offerId && record.offerId !== '0' && proof.id !== record.offerId) return undefined;
    const later = proof.followup;
    const initial = proof.resting;
    if (initial !== undefined && (!proof.id || initial <= 0n)) return undefined;
    if (initial === undefined && later) return undefined;
    const buy = record.type === 'manage_buy_offer';
    const sold = proof.sold + (later?.sold ?? 0n);
    const received = proof.received + (later?.received ?? 0n);
    if ([proof.sold, proof.received, later?.sold ?? 0n, later?.received ?? 0n].some(n => n < 0n) ||
        (sold === 0n) !== (received === 0n)) return undefined;
    const filled = buy ? received : sold;
    if (filled > requested || (!buy && initial !== undefined && proof.sold + initial > requested)) return undefined;
    const unknown = proof.id ? { id: proof.id, status: 'unknown' as const } : undefined;
    const live = later?.liveSelling;
    const restingLeft = initial === undefined ? undefined : initial - (later?.sold ?? 0n);
    if (restingLeft !== undefined && restingLeft < 0n) return undefined;
    if (!meetsOfferLimit(record, proof.sold, proof.received) ||
        (later && !meetsOfferLimit(record, later.sold, later.received)) ||
        (later?.ending && (restingLeft === 0n || filled === requested))) return unknown;
    if (live !== undefined && (live <= 0n || later?.ending || live !== restingLeft || filled === requested))
      return unknown;
    let status: OrderSnapshot['status'] = 'unknown';
    if (later?.ending) status = later.ending;
    else if (live !== undefined) status = filled > 0n ? 'partial' : 'open';
    else if (filled === requested && (initial === undefined || restingLeft === 0n)) status = 'filled';
    else if (initial === undefined && filled > 0n) status = 'partial';
    if (status === 'unknown') return unknown;
    return Object.freeze({
      status, ...(proof.id ? { id: proof.id } : {}),
      ...(filled > 0n ? { sold: amount(sold), received: amount(received) } : {}),
      ...(live !== undefined ? { remainingSelling: amount(live) } : {}),
    });
  } catch {
    return undefined;
  }
}

export type OfferCheck = Readonly<{ checkedAt: number; data: string }>;

// Store only bounded decimal strings, never SDK objects, bigint or raw XDR.
export function encodeOfferCheck(record: HistoryOperationRecord): OfferCheck | undefined {
  const p = record.offerEvidence;
  if (!p?.checkedAt) return;
  const later = p.followup;
  const data = JSON.stringify([
    p.operation, p.hash, p.owner, record.type, record.offerId, record.amount,
    pathAsset(record.sellingAsset), pathAsset(record.buyingAsset), record.price?.n, record.price?.d,
    p.id, String(p.sold), String(p.received), p.resting?.toString(),
    later && [String(later.sold), String(later.received), later.liveSelling?.toString(), later.ending],
  ]);
  return Object.freeze({ checkedAt: p.checkedAt, data });
}

export function decodeOfferCheck(record: HistoryOperationRecord, check?: OfferCheck): OfferEvidence | undefined {
  if (!check || !Number.isSafeInteger(check.checkedAt) || check.checkedAt <= 0 ||
      typeof check.data !== 'string' || check.data.length > 1024) return;
  try {
    const parts = JSON.parse(check.data);
    if (!Array.isArray(parts) || parts.length !== 15) return;
    const [operation, hash, owner, , , , , , , , id, sold, received, resting, later] = parts;
    if (id !== null && typeof id !== 'string') return;
    const units = (v: unknown) => {
      if (typeof v !== 'string' || !/^[0-9]{1,19}$/.test(v) || BigInt(v) > 9223372036854775807n)
        throw Error('invalid-offer-amount');
      return BigInt(v);
    };
    if (later !== null && (!Array.isArray(later) || later.length !== 4 ||
        ![null, 'cancelled', 'replaced'].includes(later[3]))) return;
    const proof: OfferEvidence = {
      checkedAt: check.checkedAt, operation, hash, owner, id: id ?? undefined,
      sold: units(sold), received: units(received), resting: resting === null ? undefined : units(resting),
      followup: later ? { sold: units(later[0]), received: units(later[1]),
        liveSelling: later[2] === null ? undefined : units(later[2]), ending: later[3] ?? undefined } : undefined,
    };
    const candidate = { ...record, offerEvidence: proof };
    if (encodeOfferCheck(candidate)?.data !== check.data) return;
    const order = resolveOffer(candidate, record.amount ?? '');
    if (order && order.status !== 'unknown') return proof;
  } catch { return; }
}

export function isFinalOffer(entry: import('./types').HistoryEntry) {
  return entry.kind === 'offer' && (entry.cancellation ||
    (!!entry.offerCheck && (entry.order?.status === 'filled' || entry.order?.status === 'cancelled')));
}
