import { Address, Networks, StrKey, xdr, type rpc } from '@stellar/stellar-sdk';

import type { NetworkId } from '../../../capabilities/network/networkPreferences';
import { createDappAuthorizationLedgerReader } from '../readDappAuthorizationLedger';

const address = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(7));
const now = 1_800_000_000_000;

function setup(weight = 1, medium = 1, networkId: NetworkId = 'stellar-testnet') {
  const scAddress = Address.fromString(address).toScAddress();
  if (scAddress.type !== 'scAddressTypeAccount') throw new Error('fixture address');
  const accountId = scAddress.accountId;
  const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }));
  const val = xdr.LedgerEntryData.account(
    new xdr.AccountEntry({
      accountId,
      balance: 0n,
      seqNum: 1n,
      numSubEntries: 0,
      inflationDest: null,
      flags: 0,
      homeDomain: '',
      thresholds: Uint8Array.of(weight, 1, medium, 1),
      signers: [],
      ext: xdr.AccountEntryExt.v0(),
    }),
  );
  const result = { latestLedger: 101, entries: [{ key, val }] };
  const getLedgerEntries = jest.fn().mockResolvedValue(result);
  const getNetwork = jest
    .fn()
    .mockResolvedValue({ passphrase: networkId === 'stellar-mainnet' ? Networks.PUBLIC : Networks.TESTNET });
  const getLatestLedger = jest.fn().mockResolvedValue({ sequence: 101, closeTime: String(now / 1000 - 1) });
  const read = createDappAuthorizationLedgerReader(
    networkId,
    { getNetwork, _getLatestLedger: getLatestLedger, getLedgerEntries } as Pick<
      rpc.Server,
      'getNetwork' | '_getLatestLedger' | 'getLedgerEntries'
    >,
    () => now,
  );
  return { read, getLatestLedger, getLedgerEntries, getNetwork, key };
}

it.each(['stellar-testnet', 'stellar-mainnet'] as const)(
  'requires the selected account from the same freshly closed %s ledger',
  async networkId => {
    const { read, getLedgerEntries, key } = setup(1, 1, networkId);
    await expect(read(address, () => true)).resolves.toBe(101);
    expect(getLedgerEntries).toHaveBeenCalledWith(key);
  },
);

it.each([
  [0, 0],
  [1, 2],
])('rejects disabled or insufficient master key weight %i/%i', async (weight, medium) => {
  const { read, getLatestLedger } = setup(weight, medium);
  await expect(read(address, () => true)).resolves.toBeUndefined();
  expect(getLatestLedger).not.toHaveBeenCalled();
});

it.each([
  'different-ledger',
  'stale-time',
  'invalid-close-time',
  'wrong-network',
  'missing-account',
  'retired',
] as const)('fails closed for %s', async mode => {
  const h = setup();
  if (mode === 'different-ledger')
    h.getLatestLedger.mockResolvedValue({ sequence: 102, closeTime: String(now / 1000) });
  if (mode === 'stale-time') h.getLatestLedger.mockResolvedValue({ sequence: 101, closeTime: String(now / 1000 - 46) });
  if (mode === 'invalid-close-time') h.getLatestLedger.mockResolvedValue({ sequence: 101, closeTime: 'not-a-time' });
  if (mode === 'wrong-network') h.getNetwork.mockResolvedValue({ passphrase: Networks.PUBLIC });
  if (mode === 'missing-account') h.getLedgerEntries.mockResolvedValue({ latestLedger: 101, entries: [] });
  await expect(h.read(address, () => mode !== 'retired')).resolves.toBeUndefined();
});

it('rejects Testnet RPC results before any Mainnet account lookup', async () => {
  const { read, getNetwork, getLedgerEntries } = setup(1, 1, 'stellar-mainnet');
  getNetwork.mockResolvedValue({ passphrase: Networks.TESTNET });
  await expect(read(address, () => true)).resolves.toBeUndefined();
  expect(getLedgerEntries).not.toHaveBeenCalled();
});
