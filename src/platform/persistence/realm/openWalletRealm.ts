import Realm from 'realm';
import { WALLET_REALM_SCHEMAS, WALLET_REALM_SCHEMA_VERSION } from './schemas';

export type OpenWalletRealmOptions = {
  path?: string;
};

export function walletRealmConfiguration(options: OpenWalletRealmOptions = {}): Realm.Configuration {
  return {
    ...(options.path ? { path: options.path } : {}),
    schema: [...WALLET_REALM_SCHEMAS],
    schemaVersion: WALLET_REALM_SCHEMA_VERSION,
    onMigration: () => {
      // Schema v2 added LocalePreferenceEntity; v3 added public-only
      // PendingSubmissionEntity recovery metadata; v4 added network-scoped
      // DefaultAccountPreferenceEntity; v5 adds replaceable History cache snapshots.
      // Existing records require no transformation because each change adds a new
      // top-level entity. Schema v6 adds replaceable Balance display snapshots;
      // v7 adds per-network public dApp catalog snapshots (not permissions).
      // v8 adds account/network/origin-scoped dApp read grants only.
      // v9 adds network-scoped public contacts without changing existing records.
      // v10 adds isolated replaceable public curated-asset source snapshots.
      // v11 adds isolated display-only token metadata; no image bytes or wallet authority.
      // v12 adds public dApp detail/icon candidate evidence; grants stay independent.
      // v13 adds strictly public, network/account-scoped S11 claimable snapshots and user display spam overrides.
      // v14 adds network-scoped public Recent origins, separate from permission grants.
      // v15 adds account/network/contract-scoped display-only tracked contract assets.
      // v16 adds account/network-scoped public SDEX order display snapshots.
    },
  };
}

export function openWalletRealm(options: OpenWalletRealmOptions = {}): Promise<Realm> {
  return Realm.open(walletRealmConfiguration(options));
}
