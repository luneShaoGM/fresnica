import type { AccountRecord } from '../account/types';
import { projectActiveBalanceSnapshot } from '../balance/loadBalanceSnapshot';
import type { BalanceSnapshot } from '../balance/types';
import type { NetworkContext } from '../network/types';
import type {
  StellarAccountState,
  StellarNativeBalance,
  StellarPaymentMemo,
  StellarTrustlineBalance,
} from '../stellar/types';
import type { PaymentGatewayPort } from './PaymentGateway';
import { buildPaymentReview, type PaymentReview, type PaymentReviewAsset } from './buildPaymentReview';

const MAX_STELLAR_AMOUNT_STROOPS = 9_223_372_036_854_775_807n;
const MAX_TEXT_MEMO_BYTES = 28;
const MAX_MEMO_ID = 18_446_744_073_709_551_615n;

export type PreparePaymentDependencies = Readonly<{
  gateway: PaymentGatewayPort;
  network: NetworkContext;
}>;

export type PaymentSourceBalanceSnapshot =
  | Exclude<BalanceSnapshot, { status: 'active' }>
  | (Extract<BalanceSnapshot, { status: 'active' }> &
      Readonly<{ nativeAvailable: string; canPayFee: boolean }>);

// One source-account read supplies the picker and the amount limit. The live
// preparePayment path still re-reads source, destination and ledger before review.
export async function loadPaymentSourceBalance(
  dependencies: PreparePaymentDependencies,
  account: AccountRecord,
): Promise<PaymentSourceBalanceSnapshot> {
  if (account.networkId !== dependencies.network.id) throw new Error('send-network-mismatch');
  if (account.identityKind !== 'classic') return { status: 'unsupported-account', address: account.address };
  const source = await dependencies.gateway.loadAccountState(account.address);
  if (source.status === 'inactive') {
    if (source.address !== account.address) throw new Error('payment-source-account-mismatch');
    return source;
  }
  if (source.account.address !== account.address) throw new Error('payment-source-account-mismatch');
  const ledger = await dependencies.gateway.loadLedgerParameters();
  assertLedgerParameters(ledger.baseReserveStroops, ledger.baseFeeStroops);
  const free = nativeFreeBalance(source.account, ledger.baseReserveStroops);
  if (free === undefined) throw new Error('payment-source-native-balance-missing');
  const fee = BigInt(ledger.baseFeeStroops);
  return {
    ...projectActiveBalanceSnapshot({ status: 'active', address: source.account.address, balances: source.account.balances }),
    nativeAvailable: canonicalAmount(maxZero(free - fee)),
    canPayFee: free >= fee,
  };
}

export type PaymentRequest = Readonly<{
  destination: string;
  amount: string;
  asset: PaymentReviewAsset;
  memo?: StellarPaymentMemo;
}>;

export type PaymentSourceAssetRequest = Readonly<{
  asset: PaymentReviewAsset;
  amount?: string;
}>;

export async function preparePayment(
  dependencies: PreparePaymentDependencies,
  account: AccountRecord,
  request: PaymentRequest,
): Promise<PaymentReview> {
  assertClassicSource(account, dependencies.network.id);
  const destination = validateClassicDestination(request.destination, address =>
    dependencies.gateway.isClassicAccountAddress(address),
  );
  const amount = validatePaymentAmount(request.amount);
  const amountStroops = parsePositiveStroops(amount);
  const asset = validatePaymentAsset(request.asset, address => dependencies.gateway.isClassicAccountAddress(address));
  const memo = validatePaymentMemo(request.memo);

  const sourceResult = await dependencies.gateway.loadAccountState(account.address);
  if (sourceResult.status !== 'active') {
    throw new Error('payment-source-account-inactive');
  }
  if (sourceResult.account.address !== account.address) {
    throw new Error('payment-source-account-mismatch');
  }

  const destinationResult = await dependencies.gateway.loadAccountState(destination);
  const ledger = await dependencies.gateway.loadLedgerParameters();

  validateSourceAvailability(
    sourceResult.account,
    account.address,
    asset,
    amountStroops,
    ledger.baseReserveStroops,
    ledger.baseFeeStroops,
  );

  let operation: 'payment' | 'create-account';
  if (destinationResult.status === 'inactive') {
    operation = 'create-account';
    if (asset.kind !== 'native') {
      throw new Error('payment-issued-asset-requires-existing-destination');
    }
    const minimumStartingBalance = BigInt(ledger.baseReserveStroops) * 2n;
    if (amountStroops < minimumStartingBalance) {
      throw new Error('payment-create-account-below-minimum-balance');
    }
  } else {
    operation = 'payment';
    const destinationAccount = destinationResult.account;
    if (destinationAccount.address !== destination) {
      throw new Error('payment-destination-account-mismatch');
    }
    validateDestinationCapacity(destinationAccount, destination, asset, amountStroops);
    if (memo === undefined && destinationAccount.memoRequired) {
      throw new Error('payment-destination-requires-memo');
    }
  }

  const built = await dependencies.gateway.buildPayment({
    operation,
    source: account.address,
    destination,
    asset,
    amount,
    ...(memo === undefined ? {} : { memo }),
    baseFee: String(ledger.baseFeeStroops),
  });
  if (built.source !== account.address || built.networkId !== account.networkId) {
    throw new Error('payment-built-transaction-context-mismatch');
  }

  const review = buildPaymentReview(dependencies, {
    transactionXdrBase64: built.transactionXdrBase64,
    networkId: built.networkId,
  });
  if (
    review.source !== account.address ||
    review.destination !== destination ||
    review.operation !== operation ||
    review.amount !== canonicalAmount(amountStroops) ||
    !sameAsset(review.asset, asset) ||
    !sameMemo(review.memo, memo) ||
    review.fee !== String(ledger.baseFeeStroops)
  ) {
    throw new Error('payment-review-context-mismatch');
  }
  return review;
}

export class PaymentSourceIneligibleError extends Error {}

export async function assertPaymentSourceCanSendAsset(
  dependencies: Pick<PreparePaymentDependencies, 'gateway' | 'network'>,
  account: AccountRecord,
  request: PaymentSourceAssetRequest,
): Promise<void> {
  assertClassicSource(account, dependencies.network.id);
  const asset = validatePaymentAsset(request.asset, address => dependencies.gateway.isClassicAccountAddress(address));
  const amountStroops = request.amount === undefined ? 1n : parsePositiveStroops(validatePaymentAmount(request.amount));
  const sourceResult = await dependencies.gateway.loadAccountState(account.address);
  if (sourceResult.status !== 'active') {
    if (sourceResult.address !== account.address) throw new Error('payment-source-account-mismatch');
    throw new PaymentSourceIneligibleError('payment-source-account-inactive');
  }
  if (sourceResult.account.address !== account.address) {
    throw new Error('payment-source-account-mismatch');
  }
  const ledger = await dependencies.gateway.loadLedgerParameters();
  validateSourceAvailability(
    sourceResult.account,
    account.address,
    asset,
    amountStroops,
    ledger.baseReserveStroops,
    ledger.baseFeeStroops,
  );
}

export function validateClassicDestination(
  value: string,
  isClassicAccountAddress: (address: string) => boolean,
): string {
  const destination = value.trim();
  if (!isClassicAccountAddress(destination)) {
    throw new Error('invalid-stellar-destination');
  }
  return destination;
}

export function validatePaymentAmount(value: string): string {
  const amount = value.trim();
  parsePositiveStroops(amount);
  return amount;
}

export function validatePaymentAsset(
  asset: PaymentReviewAsset,
  isClassicAccountAddress: (address: string) => boolean,
): PaymentReviewAsset {
  if (asset.kind === 'native') {
    return asset;
  }
  if (!/^[A-Za-z0-9]{1,12}$/.test(asset.code)) {
    throw new Error('invalid-stellar-asset-code');
  }
  if (!isClassicAccountAddress(asset.issuer)) {
    throw new Error('invalid-stellar-asset-issuer');
  }
  return asset;
}

export function validatePaymentTextMemo(value: string): string | undefined {
  if (value.length === 0) {
    return undefined;
  }
  if (utf8ByteLength(value) > MAX_TEXT_MEMO_BYTES) {
    throw new Error('payment-memo-too-long');
  }
  return value;
}

export function validatePaymentMemo(memo?: StellarPaymentMemo): StellarPaymentMemo | undefined {
  if (memo === undefined) {
    return undefined;
  }

  switch (memo.type) {
    case 'text': {
      const value = validatePaymentTextMemo(memo.value);
      return value === undefined ? undefined : Object.freeze({ type: 'text', value });
    }
    case 'id': {
      const value = memo.value.trim();
      if (!/^[0-9]+$/.test(value)) {
        throw new Error('payment-memo-id-invalid');
      }
      const canonical = BigInt(value);
      if (canonical > MAX_MEMO_ID) {
        throw new Error('payment-memo-id-invalid');
      }
      return Object.freeze({ type: 'id', value: canonical.toString() });
    }
    case 'hash':
    case 'return': {
      const value = memo.value.trim();
      if (!/^[0-9a-fA-F]{64}$/.test(value)) {
        throw new Error(memo.type === 'return' ? 'payment-memo-return-invalid' : 'payment-memo-hash-invalid');
      }
      return Object.freeze({ type: memo.type, value: value.toLowerCase() });
    }
    default:
      throw new Error('payment-memo-unsupported');
  }
}

function sameMemo(left?: StellarPaymentMemo, right?: StellarPaymentMemo): boolean {
  if (left === undefined || right === undefined) {
    return left === right;
  }
  return left.type === right.type && left.value === right.value;
}

function assertClassicSource(account: AccountRecord, networkId: string): void {
  if (account.networkId !== networkId) {
    throw new Error('send-network-mismatch');
  }
  if (account.identityKind !== 'classic') {
    throw new Error('send-requires-classic-account');
  }
}

function validateSourceAvailability(
  account: StellarAccountState,
  sourceAddress: string,
  asset: PaymentReviewAsset,
  amount: bigint,
  baseReserveStroops: number,
  baseFeeStroops: number,
): void {
  assertLedgerParameters(baseReserveStroops, baseFeeStroops);

  if (asset.kind === 'credit' && asset.issuer === sourceAddress) {
    ensureNativeFeeCapacity(account, baseReserveStroops, baseFeeStroops);
    return;
  }

  if (asset.kind === 'native') {
    const free = nativeFreeBalance(account, baseReserveStroops);
    const available = free === undefined ? 0n : maxZero(free - BigInt(baseFeeStroops));
    if (amount > available) {
      throw new PaymentSourceIneligibleError('payment-insufficient-source-balance');
    }
    return;
  }

  const trustline = findTrustline(account, asset);
  if (!trustline) {
    throw new PaymentSourceIneligibleError('payment-source-trustline-missing');
  }
  if (!trustline.isAuthorized) {
    throw new PaymentSourceIneligibleError('payment-source-trustline-not-authorized');
  }
  ensureNativeFeeCapacity(account, baseReserveStroops, baseFeeStroops);
  const available = maxZero(parseStroops(trustline.balance) - parseStroops(trustline.sellingLiabilities));
  if (amount > available) {
    throw new PaymentSourceIneligibleError('payment-insufficient-source-balance');
  }
}

function validateDestinationCapacity(
  account: StellarAccountState,
  destinationAddress: string,
  asset: PaymentReviewAsset,
  amount: bigint,
): void {
  if (asset.kind === 'credit' && asset.issuer === destinationAddress) {
    return;
  }

  if (asset.kind === 'native') {
    const native = findNative(account);
    if (!native) {
      throw new Error('payment-destination-native-balance-missing');
    }
    const committed = parseStroops(native.balance) + parseStroops(native.buyingLiabilities ?? '0');
    if (amount > maxZero(MAX_STELLAR_AMOUNT_STROOPS - committed)) {
      throw new Error('payment-destination-insufficient-capacity');
    }
    return;
  }

  const trustline = findTrustline(account, asset);
  if (!trustline) {
    throw new Error('payment-destination-trustline-missing');
  }
  if (!trustline.isAuthorized) {
    throw new Error('payment-destination-trustline-not-authorized');
  }
  if (trustline.limit === undefined) {
    throw new Error('payment-destination-trustline-limit-missing');
  }
  const committed = parseStroops(trustline.balance) + parseStroops(trustline.buyingLiabilities);
  const capacity = maxZero(parseStroops(trustline.limit) - committed);
  if (amount > capacity) {
    throw new Error('payment-destination-insufficient-capacity');
  }
}

function ensureNativeFeeCapacity(
  account: StellarAccountState,
  baseReserveStroops: number,
  baseFeeStroops: number,
): void {
  const free = nativeFreeBalance(account, baseReserveStroops);
  if (free === undefined || free < BigInt(baseFeeStroops)) {
    throw new PaymentSourceIneligibleError('payment-insufficient-xlm-for-fee');
  }
}

function nativeFreeBalance(account: StellarAccountState, baseReserveStroops: number): bigint | undefined {
  const native = findNative(account);
  if (!native) return undefined;
  return parseStroops(native.balance) - parseStroops(native.sellingLiabilities) - minimumBalance(account, baseReserveStroops);
}

function minimumBalance(account: StellarAccountState, baseReserveStroops: number): bigint {
  const counts = [account.subentryCount, account.numSponsoring, account.numSponsored];
  const reserveUnits = 2 + account.subentryCount + account.numSponsoring - account.numSponsored;
  if (!counts.every(count => Number.isSafeInteger(count) && count >= 0) || !Number.isSafeInteger(reserveUnits)) {
    throw new Error('invalid-ledger-reserve-or-fee');
  }
  return BigInt(Math.max(0, reserveUnits)) * BigInt(baseReserveStroops);
}

function findNative(account: StellarAccountState): StellarNativeBalance | undefined {
  return account.balances.find((balance): balance is StellarNativeBalance => balance.kind === 'native');
}

function findTrustline(
  account: StellarAccountState,
  asset: Extract<PaymentReviewAsset, { kind: 'credit' }>,
): StellarTrustlineBalance | undefined {
  return account.balances.find(
    (balance): balance is StellarTrustlineBalance =>
      balance.kind === 'credit' && balance.code === asset.code && balance.issuer === asset.issuer,
  );
}

function assertLedgerParameters(baseReserveStroops: number, baseFeeStroops: number): void {
  if (
    !Number.isSafeInteger(baseReserveStroops) ||
    baseReserveStroops < 0 ||
    !Number.isSafeInteger(baseFeeStroops) ||
    baseFeeStroops < 0
  ) {
    throw new Error('invalid-ledger-reserve-or-fee');
  }
}

function parsePositiveStroops(value: string): bigint {
  const stroops = parseStroops(value);
  if (stroops <= 0n) {
    throw new Error('invalid-stellar-amount');
  }
  return stroops;
}

function parseStroops(value: string): bigint {
  const normalized = value.trim();
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,7}))?$/.exec(normalized);
  if (!match) {
    throw new Error('invalid-stellar-amount');
  }
  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? '').padEnd(7, '0') || '0');
  const stroops = whole * 10_000_000n + fraction;
  if (stroops > MAX_STELLAR_AMOUNT_STROOPS) {
    throw new Error('invalid-stellar-amount');
  }
  return stroops;
}

function canonicalAmount(stroops: bigint): string {
  const whole = stroops / 10_000_000n;
  const fraction = (stroops % 10_000_000n).toString().padStart(7, '0');
  return `${whole}.${fraction}`;
}

function sameAsset(left: PaymentReviewAsset, right: PaymentReviewAsset): boolean {
  return left.kind === 'native'
    ? right.kind === 'native'
    : right.kind === 'credit' && left.code === right.code && left.issuer === right.issuer;
}

function maxZero(value: bigint): bigint {
  return value > 0n ? value : 0n;
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0)!;
    bytes += codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
  }
  return bytes;
}
