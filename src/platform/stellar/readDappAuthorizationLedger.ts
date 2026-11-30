import { Address, rpc, xdr } from '@stellar/stellar-sdk';

import { NETWORKS, type NetworkId } from '../../capabilities/network/networkPreferences';
import { SOROBAN_RPC_URLS } from '../../capabilities/network/sorobanRpc';

type Server = Pick<rpc.Server, 'getNetwork' | '_getLatestLedger' | 'getLedgerEntries'>;

export function createDappAuthorizationLedgerReader(
  networkId: NetworkId,
  server: Server = new rpc.Server(SOROBAN_RPC_URLS[networkId], { timeout: 5_000 }),
  now = Date.now,
) {
  return async (address: string, isCurrent: () => boolean): Promise<number | undefined> => {
    if (!isCurrent()) return undefined;
    const network = await server.getNetwork();
    if (!isCurrent() || network.passphrase !== NETWORKS[networkId].networkPassphrase) return undefined;
    const scAddress = Address.fromString(address).toScAddress();
    if (scAddress.type !== 'scAddressTypeAccount') return undefined;
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: scAddress.accountId }));
    const snapshot = await server.getLedgerEntries(key);
    if (!isCurrent() || snapshot.entries.length !== 1) return undefined;
    const entry = snapshot.entries[0];
    if (entry.key.toXDR('base64') !== key.toXDR('base64') || entry.val.type !== 'account') return undefined;
    const account = entry.val.account;
    if (account.accountId.toXDR('base64') !== scAddress.accountId.toXDR('base64')) return undefined;
    const [weight, , medium] = account.thresholds.value;
    if (weight === 0 || weight < medium) return undefined;

    // Only the raw RPC sequence/close time are needed. The pinned SDK's
    // getLatestLedger() decodes all XDR, including newer header variants.
    const latest = await server._getLatestLedger();
    const age = now() - Number(latest.closeTime) * 1000;
    if (
      !isCurrent() ||
      !Number.isSafeInteger(latest.sequence) ||
      latest.sequence <= 0 ||
      !Number.isSafeInteger(snapshot.latestLedger) ||
      snapshot.latestLedger <= 0 ||
      latest.sequence !== snapshot.latestLedger ||
      !Number.isFinite(age) ||
      age < -5_000 ||
      age > 45_000
    )
      return undefined;
    return latest.sequence;
  };
}
