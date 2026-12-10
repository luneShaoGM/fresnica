import type { AccountRecord } from '@capabilities/account/types';
import { loadHistoryPage, type HistoryDependencies } from '@capabilities/history/loadHistoryPage';
import type { HistoryPathPaymentEntry } from '@capabilities/history/types';
import type { PendingSubmissionRecord } from '@capabilities/transaction/pendingSubmission';
import { filterSwapHistoryEntries, loadSwapChainHistory, prioritizeLocalSwapRecords, projectSwapHistory, swapActivityEntries } from '../swapHistory';

jest.mock('@capabilities/history/loadHistoryPage', () => ({ loadHistoryPage: jest.fn() }));

const account = { id: 'one', networkId: 'stellar-testnet', address: 'GONE' } as AccountRecord;
const dependencies = { networkId: account.networkId } as HistoryDependencies;

function local(hash: string, state: PendingSubmissionRecord['state'], utcMs = 100): PendingSubmissionRecord {
  return {
    id: hash,
    accountId: account.id,
    networkId: account.networkId,
    sourceAddress: account.address,
    state,
    transactionHash: hash,
    intentKind: 'path-payment',
    intentKey: hash,
    createdAt: new Date(utcMs),
    updatedAt: new Date(utcMs),
  };
}

function swap(hash: string, id = hash, utcMs = 300): HistoryPathPaymentEntry {
  return {
    kind: 'path-payment',
    successful: true,
    direction: 'self',
    transactionHash: hash,
    id,
    pagingToken: id,
    operationType: 'path_payment_strict_send',
    occurredAt: new Date(utcMs).toISOString(),
    sourceAccount: account.address,
    counterparty: account.address,
    sourceAmount: '1.0000000',
    sourceAsset: { kind: 'native', code: 'XLM' },
    destinationAmount: '2.0000000',
    destinationAsset: { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
    participants: [
      { role: 'sender', identity: account.address },
      { role: 'recipient', identity: account.address },
    ],
  };
}

beforeEach(() => jest.mocked(loadHistoryPage).mockReset());

it('puts unresolved records first, then merges identical hashes and groups exact matching operations', () => {
  const confirmedFirst = swap('a0', 'one', 300);
  const confirmedSecond = { ...swap('A0', 'two', 300), sourceAmount: '9.0000000' };
  const rows = projectSwapHistory(
    account,
    [
      local('A0', 'uncertain', 200),
      local('b0', 'submitting', 10),
      local('c0', 'rejected', 100),
      { ...local('not-ours', 'uncertain'), accountId: 'other' },
      { ...local('other-network', 'uncertain'), networkId: 'stellar-mainnet' },
    ],
    [confirmedFirst, confirmedSecond, confirmedFirst, { ...swap('not-swap'), direction: 'outgoing' }, swap('d0', 'newer', 500)],
  );
  expect(rows.map(row => [row.hash.toLowerCase(), row.state])).toEqual([
    ['b0', 'submitting'],
    ['d0', 'confirmed'],
    ['a0', 'confirmed'],
    ['c0', 'rejected'],
  ]);
  expect(rows[2].operations.map(operation => [operation.id, operation.sourceAmount])).toEqual([
    ['one', '1.0000000'],
    ['two', '9.0000000'],
  ]);
});

it('never prunes an unresolved old record out of the ten recent terminal results', () => {
  const pending = local('old', 'uncertain', 1);
  const records = Array.from({ length: 12 }, (_, index) => local(String(index), 'confirmed', 100 + index));
  expect(prioritizeLocalSwapRecords([...records, pending])).toEqual(
    [pending, ...records.slice(2).reverse()],
  );
});

it('reuses Activity pages and accepts only successful in-scope different-asset self path payments', async () => {
  const known = swap('hash');
  const mismatched = { ...swap('mismatch'), participants: [known.participants[0], { role: 'recipient', identity: 'GOTHER' }] } as HistoryPathPaymentEntry;
  jest.mocked(loadHistoryPage)
    .mockResolvedValueOnce({ status: 'active', entries: [{ ...known, direction: 'incoming' }, mismatched], nextCursor: 'two' })
    .mockResolvedValueOnce({
      status: 'active',
      entries: [{ ...known, destinationAsset: known.sourceAsset }, known],
    });
  await expect(loadSwapChainHistory(dependencies, account, () => true)).resolves.toEqual([known]);
  expect(loadHistoryPage).toHaveBeenNthCalledWith(1, dependencies, account, { cursor: undefined, limit: 50 });
  expect(loadHistoryPage).toHaveBeenNthCalledWith(2, dependencies, account, { cursor: 'two', limit: 50 });
});

it('drops an obsolete page and never requests the next cursor after scope retirement', async () => {
  let active = true;
  jest.mocked(loadHistoryPage).mockImplementationOnce(async () => {
    active = false;
    return { status: 'active', entries: [swap('old')], nextCursor: 'old-cursor' };
  });
  await expect(loadSwapChainHistory(dependencies, account, () => active)).resolves.toEqual([]);
  expect(loadHistoryPage).toHaveBeenCalledTimes(1);
});

it('matches recent operation asset codes/issuers and original hashes without conflating receipt outcomes', () => {
  const operation = swap('BEEF', 'op-one');
  const another = {
    ...swap('BEEF', 'op-two'), sourceAsset: { kind: 'credit', code: 'USD', issuer: 'GOTHER' },
    destinationAsset: { kind: 'credit', code: 'EUR', issuer: 'GSECOND' },
  } as const;
  const projected = projectSwapHistory(account, [
    local('rejected-hash', 'rejected'), local('unknown-hash', 'uncertain'), local('inflight-hash', 'submitting'),
    local('confirmed-locally', 'confirmed'),
  ], [operation, another]);
  const { entries, localSwaps } = swapActivityEntries(account, projected);
  const ids = (search: string, status: Parameters<typeof filterSwapHistoryEntries>[3]) =>
    filterSwapHistoryEntries(entries, localSwaps, search, status).map(entry => entry.id);
  expect(ids('GiSSuEr', 'successful')).toEqual(['op-one']);
  expect(ids('gother', 'all')).toEqual(['op-two']);
  expect(ids(' usd ', 'all')).toEqual(['op-one', 'op-two']);
  expect(ids('xlm', 'all')).toEqual(['op-one']);
  expect(ids('bEeF', 'successful')).toEqual(['op-one', 'op-two']);
  expect(ids('hash', 'pending')).toEqual(['local-swap:unknown-hash', 'local-swap:inflight-hash']);
  expect(ids('hash', 'failed')).toEqual(['local-swap:rejected-hash']);
  expect(ids('confirmed-locally', 'successful')).toEqual(['local-swap:confirmed-locally']);
  expect(ids('USD', 'pending')).toEqual([]); // The local journal does not know either asset.
  expect(filterSwapHistoryEntries(entries, localSwaps, '   ', 'all')).toBe(entries);
});
