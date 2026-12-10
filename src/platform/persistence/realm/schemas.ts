import type Realm from 'realm';

export const WALLET_REALM_SCHEMA_VERSION = 16;

export const CLAIMABLE_CACHE_ENTITY = 'ClaimableCacheEntity';
export const CLAIMABLE_RISK_OVERRIDE_ENTITY = 'ClaimableRiskOverrideEntity';
export const CLAIMABLE_CACHE_SCHEMA = {
  name: CLAIMABLE_CACHE_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    accountAddress: 'string',
    version: 'int',
    savedAt: 'date',
    payloadJson: 'string',
  },
} satisfies Realm.ObjectSchema;
export const CLAIMABLE_RISK_OVERRIDE_SCHEMA = {
  name: CLAIMABLE_RISK_OVERRIDE_ENTITY,
  primaryKey: 'id',
  properties: { id: 'string', networkId: 'string', accountAddress: 'string', balanceId: 'string', hidden: 'bool' },
} satisfies Realm.ObjectSchema;

export const CONTACT_ENTITY = 'ContactEntity';
export const CONTACT_SCHEMA = {
  name: CONTACT_ENTITY,
  primaryKey: 'id',
  properties: { id: 'string', networkId: 'string', name: 'string', address: 'string', memoJson: 'string?' },
} satisfies Realm.ObjectSchema;

export const ACCOUNT_ENTITY = 'AccountEntity';
export const SIGNER_ENTITY = 'SignerEntity';
export const ACCOUNT_SIGNER_REFERENCE_ENTITY = 'AccountSignerReferenceEntity';
export const LOCALE_PREFERENCE_ENTITY = 'LocalePreferenceEntity';
export const DEFAULT_ACCOUNT_PREFERENCE_ENTITY = 'DefaultAccountPreferenceEntity';
export const PENDING_SUBMISSION_ENTITY = 'PendingSubmissionEntity';
export const BALANCE_CACHE_SNAPSHOT_ENTITY = 'BalanceCacheSnapshotEntity';
export const DAPP_CATALOG_CACHE_ENTITY = 'DappCatalogCacheEntity';
export const DAPP_DETAIL_CACHE_ENTITY = 'DappDetailCacheEntity';
export const CURATED_ASSET_SOURCE_CACHE_ENTITY = 'CuratedAssetSourceCacheEntity';
export const TOKEN_METADATA_CACHE_ENTITY = 'TokenMetadataCacheEntity';
export const DAPP_PERMISSION_GRANT_ENTITY = 'DappPermissionGrantEntity';
export const HISTORY_CACHE_SNAPSHOT_ENTITY = 'HistoryCacheSnapshotEntity';

export const ACCOUNT_SCHEMA = {
  name: ACCOUNT_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    address: 'string',
    identityKind: 'string',
    networkId: 'string',
    label: 'string',
    sortOrder: 'int',
    hidden: 'bool',
    createdAt: 'date',
    updatedAt: 'date',
  },
} satisfies Realm.ObjectSchema;

export const SIGNER_SCHEMA = {
  name: SIGNER_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    publicKey: 'string',
    kind: 'string',
    envelopeJson: 'string?',
    envelopeRevision: 'string?',
    recoveryKind: 'string?',
    backupState: 'string?',
    providerId: 'string?',
    providerMetadataJson: 'string?',
    createdAt: 'date',
    updatedAt: 'date',
  },
} satisfies Realm.ObjectSchema;

export const ACCOUNT_SIGNER_REFERENCE_SCHEMA = {
  name: ACCOUNT_SIGNER_REFERENCE_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    accountId: 'string',
    signerId: 'string',
    createdAt: 'date',
  },
} satisfies Realm.ObjectSchema;

export const LOCALE_PREFERENCE_SCHEMA = {
  name: LOCALE_PREFERENCE_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    locale: 'string',
    updatedAt: 'date',
  },
} satisfies Realm.ObjectSchema;

export const DEFAULT_ACCOUNT_PREFERENCE_SCHEMA = {
  name: DEFAULT_ACCOUNT_PREFERENCE_ENTITY,
  primaryKey: 'networkId',
  properties: {
    networkId: 'string',
    accountId: 'string',
    updatedAt: 'date',
  },
} satisfies Realm.ObjectSchema;

export const PENDING_SUBMISSION_SCHEMA = {
  name: PENDING_SUBMISSION_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    accountId: 'string',
    sourceAddress: 'string',
    transactionHash: 'string',
    intentKind: 'string',
    intentKey: 'string',
    state: 'string',
    createdAt: 'date',
    updatedAt: 'date',
    lastCheckedAt: 'date?',
    ledger: 'int?',
    resultCode: 'string?',
  },
} satisfies Realm.ObjectSchema;

export const HISTORY_CACHE_SNAPSHOT_SCHEMA = {
  name: HISTORY_CACHE_SNAPSHOT_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    accountAddress: 'string',
    schemaVersion: 'int',
    lastSuccessfulHorizonUpdateAt: 'date',
    entriesJson: 'string',
    detailsJson: 'string',
  },
} satisfies Realm.ObjectSchema;

export const BALANCE_CACHE_SNAPSHOT_SCHEMA = {
  name: BALANCE_CACHE_SNAPSHOT_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    accountAddress: 'string',
    schemaVersion: 'int',
    lastSuccessfulUpdateAt: 'date',
    balanceJson: 'string',
  },
} satisfies Realm.ObjectSchema;

export const CURATED_ASSET_SOURCE_CACHE_SCHEMA = {
  name: CURATED_ASSET_SOURCE_CACHE_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    sourceId: 'string',
    schemaVersion: 'int',
    savedAt: 'date',
    payloadJson: 'string',
  },
} satisfies Realm.ObjectSchema;

export const TOKEN_METADATA_CACHE_SCHEMA = {
  name: TOKEN_METADATA_CACHE_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    code: 'string',
    issuer: 'string',
    schemaVersion: 'int',
    savedAt: 'date',
    payloadJson: 'string',
  },
} satisfies Realm.ObjectSchema;

export const DAPP_DETAIL_CACHE_SCHEMA = {
  name: DAPP_DETAIL_CACHE_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    appId: 'string',
    schemaVersion: 'int',
    savedAt: 'date',
    payloadJson: 'string',
  },
} satisfies Realm.ObjectSchema;

export const DAPP_CATALOG_CACHE_SCHEMA = {
  name: DAPP_CATALOG_CACHE_ENTITY,
  primaryKey: 'networkId',
  properties: {
    networkId: 'string',
    schemaVersion: 'int',
    savedAt: 'date',
    payloadJson: 'string',
  },
} satisfies Realm.ObjectSchema;

// Independent from public catalog cache: never derive wallet consent from
// a catalog entry, local visit history or URL itself.
export const DAPP_PERMISSION_GRANT_SCHEMA = {
  name: DAPP_PERMISSION_GRANT_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    accountId: 'string',
    origin: 'string',
    createdAt: 'date',
  },
} satisfies Realm.ObjectSchema;

export const DAPP_RECENT_ENTITY = 'DappRecentEntity';
export const DAPP_RECENT_SCHEMA = {
  name: DAPP_RECENT_ENTITY,
  primaryKey: 'networkId',
  properties: { networkId: 'string', originsJson: 'string' },
} satisfies Realm.ObjectSchema;

export const CONTRACT_ASSET_ENTITY = 'ContractAssetEntity';
export const CONTRACT_ASSET_SCHEMA = {
  name: CONTRACT_ASSET_ENTITY,
  primaryKey: 'id',
  properties: { id: 'string', networkId: 'string', accountAddress: 'string', contractId: 'string', payloadJson: 'string' },
} satisfies Realm.ObjectSchema;

export const ORDER_CACHE_ENTITY = 'OrderCacheEntity';
export const ORDER_CACHE_SCHEMA = {
  name: ORDER_CACHE_ENTITY,
  primaryKey: 'id',
  properties: {
    id: 'string',
    networkId: 'string',
    accountId: 'string',
    accountAddress: 'string',
    savedAt: 'date',
    version: 'int',
    offersJson: 'string',
  },
} satisfies Realm.ObjectSchema;

export const WALLET_REALM_SCHEMAS = [
  ORDER_CACHE_SCHEMA,
  CONTRACT_ASSET_SCHEMA,
  DAPP_RECENT_SCHEMA,
  CLAIMABLE_CACHE_SCHEMA,
  CLAIMABLE_RISK_OVERRIDE_SCHEMA,
  CONTACT_SCHEMA,
  ACCOUNT_SCHEMA,
  SIGNER_SCHEMA,
  ACCOUNT_SIGNER_REFERENCE_SCHEMA,
  LOCALE_PREFERENCE_SCHEMA,
  DEFAULT_ACCOUNT_PREFERENCE_SCHEMA,
  PENDING_SUBMISSION_SCHEMA,
  HISTORY_CACHE_SNAPSHOT_SCHEMA,
  BALANCE_CACHE_SNAPSHOT_SCHEMA,
  DAPP_CATALOG_CACHE_SCHEMA,
  DAPP_DETAIL_CACHE_SCHEMA,
  CURATED_ASSET_SOURCE_CACHE_SCHEMA,
  TOKEN_METADATA_CACHE_SCHEMA,
  DAPP_PERMISSION_GRANT_SCHEMA,
] as const;
