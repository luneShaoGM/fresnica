import { claimableCreationEvidence, enrichClaimableRecords, retainReferenceEvidence } from '../claimableEffects';
import type { HistoryGatewayPort, HistoryOperationEffects } from '../HistoryGateway';
import { mapHistoryEntry } from '../loadHistoryPage';
import { normalizeHistoryCacheSnapshot } from '../HistoryCacheRepository';
import { effectsBalance, effectsPeer, effectsSource } from './claimableEffects.fixtures';
import { controlRecord } from './classicControlHistory.fixtures';

const record = controlRecord('create_claimable_balance', {}, {
  asset: { kind: 'native' },
  amount: '1.2',
  claimants: [{ destination: effectsPeer, predicate: { unconditional: true } }],
});
const marker = {
  type: 'claimable_balance_created',
  account: effectsSource,
  balanceId: effectsBalance,
  asset: { kind: 'native' },
  amount: '1.2000000',
} as const;
const proof: HistoryOperationEffects = { operationId: record.id, complete: true, records: [marker] };

it('binds a creation only to its complete, unique, matching ledger effect', () => {
  expect(claimableCreationEvidence({ ...record, claimableEffects: proof })).toMatchObject({ balanceId: effectsBalance });
  for (const changes of [
    { complete: false },
    { operationId: 'different-operation' },
    { records: [marker, marker] },
    { records: [{ ...marker, account: effectsPeer }] },
    { records: [{ ...marker, amount: '1.2000001' }] },
    { records: [{ ...marker, balanceId: 'bad' }] },
  ]) {
    expect(claimableCreationEvidence({ ...record, claimableEffects: { ...proof, ...changes } })).toBeUndefined();
  }
  expect(claimableCreationEvidence({
    ...record, claimableEffects: proof, balanceId: '00000000' + 'b'.repeat(64),
  })).toBeUndefined();
});

it('enriches the receiving claimant with a matching ID and preserves validated evidence during a degraded refresh', async () => {
  const loadOperationEffects = jest.fn(async () => proof);
  const [enriched] = await enrichClaimableRecords({ loadOperationEffects } as unknown as HistoryGatewayPort, [record], effectsPeer);
  const entry = mapHistoryEntry(enriched, effectsPeer);
  const bare = mapHistoryEntry(record, effectsPeer);
  expect(loadOperationEffects).toHaveBeenCalledWith(expect.objectContaining({ operationId: record.id, accountAddress: effectsPeer }));
  expect(entry).toMatchObject({ kind: 'claimable-create', balanceId: effectsBalance, role: 'claimant' });
  expect(retainReferenceEvidence(bare, entry)).toBe(entry);
  expect(retainReferenceEvidence({ ...bare, amount: '2' } as typeof bare, entry)).not.toBe(entry);
});

it('preserves creation IDs in offline cache and rejects confused balance evidence', () => {
  const entry = mapHistoryEntry({ ...record, claimableEffects: proof }, effectsPeer);
  if (entry.kind !== 'claimable-create') throw new Error('fixture');
  const partition = { networkId: 'test', accountAddress: effectsPeer };
  const snapshot = { schemaVersion: 1 as const, lastSuccessfulHorizonUpdateAt: new Date(), entries: [entry], details: [] };
  expect(normalizeHistoryCacheSnapshot(snapshot, partition).entries[0]).toEqual(entry);
  expect(() => normalizeHistoryCacheSnapshot({
    ...snapshot, entries: [{ ...entry, balanceId: '00000000' + 'b'.repeat(64) }],
  }, partition)).toThrow();
});
