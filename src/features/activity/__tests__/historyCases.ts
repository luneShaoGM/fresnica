import type { HistoryEntry, HistoryEntryBase, HistoryUnsupportedEntry } from '@capabilities/history/types';
import type { HistoryOperationDetails } from '@capabilities/history/loadHistoryOperationDetails';
import type { ActivityLocalSwap } from '../activityLocalSwap';

export const fixtureWallet = 'G' + 'A'.repeat(55);
export const fixturePeer = 'G' + 'B'.repeat(55);
export const fixtureIssuer = 'G' + 'C'.repeat(55);
const fixtureContract = 'C' + 'D'.repeat(55);
const xlm = { kind: 'native', code: 'XLM' } as const;
const usd = { kind: 'credit', code: 'USDC', issuer: fixtureIssuer } as const;
const balance = '00000000' + 'e'.repeat(64);
const pool = 'f'.repeat(64);
export type HistoryCase = Readonly<{ name: string; entry: HistoryEntry; result: HistoryOperationDetails; localSwap?: ActivityLocalSwap; reconcileError?: boolean }>;

export function historyCases(now = new Date('2026-12-28T13:00:00Z')): readonly HistoryCase[] {
  const rows: HistoryCase[] = [];
  const base = (operationType: string): HistoryEntryBase & { successful: true } => {
    const n = rows.length + 1;
    const when = new Date(now); when.setDate(when.getDate() - Math.floor((n - 1) / 6)); when.setHours(12, 60 - n, 0, 0);
    return { id: `fixture-operation-${String(n).padStart(2, '0')}`, pagingToken: `fixture-${n}`, operationType, occurredAt: when.toISOString(), transactionHash: 'fixture' + '0'.repeat(56) + String(n).padStart(4, '0'), sourceAccount: fixtureWallet, successful: true };
  };
  const add = (name: string, original: HistoryEntry) => {
    const examples = {
      'received-usdc': { chargedStroops: '100', payer: fixturePeer, operationCount: 1 },
      'sent-xlm': { chargedStroops: '300', payer: fixtureWallet, operationCount: 3 },
      'failed-payment': { chargedStroops: '1250', payer: fixtureIssuer, operationCount: 2, innerTransactionHash: 'dec1' + '0'.repeat(60) },
    } as const;
    const example = examples[name as keyof typeof examples];
    const hash = 'dec0' + '0'.repeat(56) + (rows.length + 1).toString(16).padStart(4, '0');
    const entry: HistoryEntry = example && typeof original.successful === 'boolean' ? {
      ...original, transactionHash: hash,
      transactionEvidence: { hash, successful: original.successful, ledger: 12345678 + rows.length,
        operationCount: example.operationCount, fee: { chargedStroops: example.chargedStroops, payer: example.payer,
          ...('innerTransactionHash' in example ? { innerTransactionHash: example.innerTransactionHash } : {}) } },
    } : original;
    rows.push({ name, entry, result: { status: 'ready', entry } });
  };
  const parties = (sender: string, recipient: string) => [{ role: 'sender', identity: sender }, { role: 'recipient', identity: recipient }] as const;
  add('received-usdc', { ...base('payment'), kind: 'payment', direction: 'incoming', amount: '250', asset: usd, counterparty: fixturePeer, sourceAccount: fixturePeer, participants: parties(fixturePeer, fixtureWallet) });
  add('sent-xlm', { ...base('payment'), kind: 'payment', direction: 'outgoing', amount: '45', asset: xlm, counterparty: fixturePeer, participants: parties(fixtureWallet, fixturePeer), recipientMemo: { recipient: fixturePeer, memo: { type: 'text', value: 'Test invoice' } } });
  add('swapped-xlm', { ...base('path_payment_strict_send'), kind: 'path-payment', direction: 'self', sourceAmount: '150', sourceAsset: xlm, destinationAmount: '22.5', destinationAsset: usd, counterparty: fixtureWallet, participants: parties(fixtureWallet, fixtureWallet) });
  for (const reconcileError of [false, true]) {
    const entry: HistoryUnsupportedEntry = { ...base('fixture-local-swap'), successful: undefined, kind: 'unsupported', reason: 'operation-shape' };
    rows.push({ name: reconcileError ? 'pending-swap / reconcile-error' : 'pending-swap', entry, result: { status: 'ready', entry }, localSwap: { entry, state: reconcileError ? 'uncertain' : 'submitting' }, reconcileError });
  }
  add('trust-usdc', { ...base('change_trust'), kind: 'change-trust', asset: usd, limit: '10000', participants: [{ role: 'trustor', identity: fixtureWallet }, { role: 'issuer', identity: fixtureIssuer }] });
  add('offer-usdc', { ...base('manage_sell_offer'), kind: 'offer', sellingAsset: usd, buyingAsset: xlm, amount: '40', price: { n: 20, d: 3 }, offerId: '31742051', cancellation: false });
  add('pool-exit', { ...base('liquidity_pool_withdraw'), kind: 'liquidity-pool', poolId: pool, shares: '10', reserves: [{ asset: xlm, amount: '180' }, { asset: usd, amount: '25.4' }] });
  add('account-create', { ...base('create_account'), kind: 'create-account', direction: 'outgoing', startingBalance: '1.5', counterparty: fixturePeer, participants: [{ role: 'funder', identity: fixtureWallet }, { role: 'created-account', identity: fixturePeer }] });
  const event = { type: 'transfer', asset: usd, amount: '25', direction: 'incoming', from: fixturePeer, to: fixtureWallet } as const;
  add('contract-call', { ...base('invoke_host_function'), kind: 'contract', hostFunction: 'invoke', contractId: fixtureContract, functionName: 'transfer', events: [event] });
  add('failed-payment', { ...base('payment'), kind: 'failed', successful: false, relatedAccounts: [fixtureWallet, fixturePeer], subject: { kind: 'account', address: fixturePeer } });
  add('claim-created', { ...base('create_claimable_balance'), kind: 'claimable-create', asset: usd, amount: '25', role: 'funder', balanceId: balance, claimants: [{ destination: fixturePeer, predicate: { unconditional: true } }] });
  add('claim-received', { ...base('claim_claimable_balance'), kind: 'claimable-reference', balanceId: balance, asset: usd, amount: '25' });
  add('claim-unknown', { ...base('claim_claimable_balance'), kind: 'claimable-reference', balanceId: balance });
  add('claim-clawback', { ...base('clawback_claimable_balance'), kind: 'claimable-reference', balanceId: balance, asset: usd, amount: '10', sourceAccount: fixtureIssuer });
  add('clawback', { ...base('clawback'), kind: 'clawback', asset: usd, amount: '12', holder: fixtureWallet, holderBase: fixtureWallet, role: 'holder', sourceAccount: fixtureIssuer });
  add('trust-authorized', { ...base('allow_trust'), kind: 'trust-authorization', asset: usd, trustor: fixtureWallet, authorization: 'authorized', sourceAccount: fixtureIssuer });
  add('trust-flags', { ...base('set_trust_line_flags'), kind: 'trust-flags', asset: usd, trustor: fixtureWallet, setFlags: [1, 4], clearFlags: [2], sourceAccount: fixtureIssuer });
  add('sponsorship-begin', { ...base('begin_sponsoring_future_reserves'), kind: 'sponsorship', sponsor: fixtureWallet, beneficiary: fixturePeer, role: 'sponsor' });
  add('sponsorship-end', { ...base('end_sponsoring_future_reserves'), kind: 'sponsorship', sponsor: fixturePeer, beneficiary: fixtureWallet, role: 'beneficiary' });
  add('account-options', { ...base('set_options'), kind: 'account-control', parameters: { home_domain: 'fixture.invalid', signer_key: fixturePeer, signer_weight: 1, low_threshold: 1, med_threshold: 2, high_threshold: 3 } });
  add('account-merge', { ...base('account_merge'), kind: 'account-control', parameters: { account: fixtureWallet, into: fixturePeer }, counterparty: fixturePeer });
  add('sponsorship-revoked', { ...base('revoke_sponsorship'), kind: 'account-control', parameters: { account_id: fixturePeer } });
  add('historical-inflation', { ...base('inflation'), kind: 'account-control', parameters: {} });
  add('data-change', { ...base('manage_data'), kind: 'maintenance', dataName: 'fixture.memo_required' });
  add('extend-ttl', { ...base('extend_footprint_ttl'), kind: 'maintenance', extendTo: 100000 });
  add('restore-entries', { ...base('restore_footprint'), kind: 'maintenance' });
  add('sequence-bump', { ...base('bump_sequence'), kind: 'maintenance', bumpTo: '1234567890' });
  add('contract-create', { ...base('invoke_host_function'), kind: 'contract', hostFunction: 'create', creationOrigin: 'address', deployer: fixtureWallet });
  add('contract-constructor', { ...base('invoke_host_function'), kind: 'contract', hostFunction: 'create-v2', creationOrigin: 'address', deployer: fixtureWallet, events: [] });
  add('contract-upload', { ...base('invoke_host_function'), kind: 'contract', hostFunction: 'upload' });
  add('contract-events-unavailable', { ...base('invoke_host_function'), kind: 'contract', hostFunction: 'invoke', contractId: fixtureContract, functionName: 'transfer' });
  add('unsupported-shape', { ...base('manage_data'), kind: 'unsupported', reason: 'operation-shape' });
  for (const status of ['not-found', 'not-associated'] as const) {
    const entry: HistoryUnsupportedEntry = { ...base('fixture-' + status), kind: 'unsupported', reason: 'operation-type', successful: undefined };
    rows.push({ name: status, entry, result: { status } });
  }
  // additional variants supported by the current Mobile history decoder
  add('trustline-removal', { ...base('change_trust'), kind: 'change-trust', asset: usd, limit: '0', participants: [{ role: 'trustor', identity: fixtureWallet }, { role: 'issuer', identity: fixtureIssuer }] });
  add('buy-offer', { ...base('manage_buy_offer'), kind: 'offer', sellingAsset: xlm, buyingAsset: usd, amount: '8', price: { n: 3, d: 20 }, offerId: '31742052', cancellation: false });
  add('passive-offer', { ...base('create_passive_sell_offer'), kind: 'offer', sellingAsset: usd, buyingAsset: xlm, amount: '12', price: { n: 20, d: 3 }, cancellation: false });
  add('offer-cancellation', { ...base('manage_sell_offer'), kind: 'offer', sellingAsset: usd, buyingAsset: xlm, amount: '0', price: { n: 20, d: 3 }, offerId: '31742053', cancellation: true });
  add('pool-deposit', { ...base('liquidity_pool_deposit'), kind: 'liquidity-pool', poolId: pool, shares: '2.5', reserves: [{ asset: xlm, amount: '20' }, { asset: usd, amount: '3.5' }] });
  add('path-payment', { ...base('path_payment_strict_receive'), kind: 'path-payment', direction: 'outgoing', sourceAmount: '25', sourceAsset: xlm, destinationAmount: '3.5', destinationAsset: usd, counterparty: fixturePeer, participants: parties(fixtureWallet, fixturePeer) });
  add('trust-revoked', { ...base('allow_trust'), kind: 'trust-authorization', asset: usd, trustor: fixtureWallet, authorization: 'revoked', sourceAccount: fixtureIssuer });
  add('contract-events-empty', { ...base('invoke_host_function'), kind: 'contract', hostFunction: 'invoke', contractId: fixtureContract, functionName: 'get_balance', events: [] });
  add('unknown-operation', { ...base('fixture_unknown'), kind: 'unsupported', reason: 'operation-type', successful: undefined });
  for (const [name, order] of [
    ['offer-partial', { status: 'partial', sold: '60', received: '15', remainingSelling: '40' }],
    ['offer-filled', { status: 'filled', sold: '100', received: '26' }],
    ['offer-open', { status: 'open', remainingSelling: '100' }],
    ['offer-after-cancel', { status: 'cancelled', sold: '40', received: '10' }],
    ['offer-replaced', { status: 'replaced' }],
  ] as const) {
    add(name, { ...base('manage_sell_offer'), kind: 'offer', sellingAsset: xlm, buyingAsset: usd,
      amount: '100', price: { n: 1, d: 4 }, offerId: String(31742054 + rows.length), cancellation: false, order });
  }
  return rows;
}
