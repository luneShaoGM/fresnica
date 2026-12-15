import {
  CLAIMABLE_CACHE_ENTITY,
  CLAIMABLE_CACHE_SCHEMA,
  CLAIMABLE_RISK_OVERRIDE_ENTITY,
  CLAIMABLE_RISK_OVERRIDE_SCHEMA,
  CONTACT_SCHEMA,
  BALANCE_CACHE_SNAPSHOT_ENTITY,
  BALANCE_CACHE_SNAPSHOT_SCHEMA,
  DAPP_CATALOG_CACHE_ENTITY,
  DAPP_CATALOG_CACHE_SCHEMA,
  DAPP_DETAIL_CACHE_ENTITY,
  DAPP_DETAIL_CACHE_SCHEMA,
  CURATED_ASSET_SOURCE_CACHE_ENTITY,
  CURATED_ASSET_SOURCE_CACHE_SCHEMA,
  TOKEN_METADATA_CACHE_ENTITY,
  TOKEN_METADATA_CACHE_SCHEMA,
  DAPP_PERMISSION_GRANT_ENTITY,
  DAPP_PERMISSION_GRANT_SCHEMA,
  ACCOUNT_ENTITY,
  ACCOUNT_SCHEMA,
  ACCOUNT_SIGNER_REFERENCE_ENTITY,
  ACCOUNT_SIGNER_REFERENCE_SCHEMA,
  LOCALE_PREFERENCE_ENTITY,
  LOCALE_PREFERENCE_SCHEMA,
  DEFAULT_ACCOUNT_PREFERENCE_ENTITY,
  DEFAULT_ACCOUNT_PREFERENCE_SCHEMA,
  HISTORY_CACHE_SNAPSHOT_ENTITY,
  HISTORY_CACHE_SNAPSHOT_SCHEMA,
  PENDING_SUBMISSION_ENTITY,
  PENDING_SUBMISSION_SCHEMA,
  SIGNER_ENTITY,
  SIGNER_SCHEMA,
  WALLET_REALM_SCHEMAS,
  WALLET_REALM_SCHEMA_VERSION,
  DAPP_RECENT_SCHEMA,
  CONTRACT_ASSET_SCHEMA,
  ORDER_CACHE_SCHEMA,
} from '../schemas';

describe('Realm wallet schema v16', () => {
  it('adds the display-only order cache without changing wallet entity identities', () => {
    expect(WALLET_REALM_SCHEMA_VERSION).toBe(16);
    expect(WALLET_REALM_SCHEMAS).toEqual([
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
    ]);
    expect(CLAIMABLE_CACHE_SCHEMA.name).toBe(CLAIMABLE_CACHE_ENTITY);
    expect(CLAIMABLE_RISK_OVERRIDE_SCHEMA.name).toBe(CLAIMABLE_RISK_OVERRIDE_ENTITY);
    expect(CLAIMABLE_CACHE_SCHEMA.properties).not.toHaveProperty('xdr');
    expect(CLAIMABLE_CACHE_SCHEMA.properties).not.toHaveProperty('keyMaterial');
    expect(CLAIMABLE_RISK_OVERRIDE_SCHEMA.properties).not.toHaveProperty('signerId');
    expect(BALANCE_CACHE_SNAPSHOT_SCHEMA.name).toBe(BALANCE_CACHE_SNAPSHOT_ENTITY);
    expect(DAPP_CATALOG_CACHE_SCHEMA.name).toBe(DAPP_CATALOG_CACHE_ENTITY);
    expect(DAPP_DETAIL_CACHE_SCHEMA.name).toBe(DAPP_DETAIL_CACHE_ENTITY);
    expect(DAPP_DETAIL_CACHE_SCHEMA.properties).not.toHaveProperty('accountId');
    expect(DAPP_DETAIL_CACHE_SCHEMA.properties).not.toHaveProperty('imageBytes');
    expect(DAPP_DETAIL_CACHE_SCHEMA.properties).not.toHaveProperty('grants');
    expect(CURATED_ASSET_SOURCE_CACHE_SCHEMA.name).toBe(CURATED_ASSET_SOURCE_CACHE_ENTITY);
    expect(TOKEN_METADATA_CACHE_SCHEMA.name).toBe(TOKEN_METADATA_CACHE_ENTITY);
    expect(TOKEN_METADATA_CACHE_SCHEMA.properties).not.toHaveProperty('accountId');
    expect(TOKEN_METADATA_CACHE_SCHEMA.properties).not.toHaveProperty('imageBytes');
    expect(CURATED_ASSET_SOURCE_CACHE_SCHEMA.properties).not.toHaveProperty('accountId');
    expect(DAPP_PERMISSION_GRANT_SCHEMA.name).toBe(DAPP_PERMISSION_GRANT_ENTITY);
    expect(DAPP_PERMISSION_GRANT_SCHEMA.primaryKey).toBe('id');
    expect(DAPP_PERMISSION_GRANT_SCHEMA.properties).toEqual({
      id: 'string',
      networkId: 'string',
      accountId: 'string',
      origin: 'string',
      createdAt: 'date',
    });
    expect(DAPP_CATALOG_CACHE_SCHEMA.primaryKey).toBe('networkId');
    expect(DAPP_CATALOG_CACHE_SCHEMA.properties).not.toHaveProperty('accountId');
    expect(DAPP_CATALOG_CACHE_SCHEMA.properties).not.toHaveProperty('grants');
    expect(ACCOUNT_SCHEMA.name).toBe(ACCOUNT_ENTITY);
    expect(SIGNER_SCHEMA.name).toBe(SIGNER_ENTITY);
    expect(ACCOUNT_SIGNER_REFERENCE_SCHEMA.name).toBe(ACCOUNT_SIGNER_REFERENCE_ENTITY);
    expect(LOCALE_PREFERENCE_SCHEMA.name).toBe(LOCALE_PREFERENCE_ENTITY);
    expect(DEFAULT_ACCOUNT_PREFERENCE_SCHEMA.name).toBe(DEFAULT_ACCOUNT_PREFERENCE_ENTITY);
    expect(PENDING_SUBMISSION_SCHEMA.name).toBe(PENDING_SUBMISSION_ENTITY);
    expect(HISTORY_CACHE_SNAPSHOT_SCHEMA.name).toBe(HISTORY_CACHE_SNAPSHOT_ENTITY);
  });

  it('stores Account fields one-to-one without persisting derived watch-only state', () => {
    expect(ACCOUNT_SCHEMA).toEqual({
      name: 'AccountEntity',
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
    });
    expect(ACCOUNT_SCHEMA.properties).not.toHaveProperty('watchOnly');
  });

  it('stores only the approved Signer persistence surface', () => {
    expect(SIGNER_SCHEMA).toEqual({
      name: 'SignerEntity',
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
    });

    for (const forbidden of [
      'passphrase',
      'appPasscode',
      'mnemonic',
      'secret',
      'walletUnlockKey',
      'decryptedSignerMaterial',
      'biometricCipher',
    ]) {
      expect(SIGNER_SCHEMA.properties).not.toHaveProperty(forbidden);
    }
  });

  it('stores account-signer relationships by stable ids instead of Realm object links', () => {
    expect(ACCOUNT_SIGNER_REFERENCE_SCHEMA).toEqual({
      name: 'AccountSignerReferenceEntity',
      primaryKey: 'id',
      properties: {
        id: 'string',
        accountId: 'string',
        signerId: 'string',
        createdAt: 'date',
      },
    });
  });

  it('persists only the selected locale and its update timestamp', () => {
    expect(LOCALE_PREFERENCE_SCHEMA).toEqual({
      name: 'LocalePreferenceEntity',
      primaryKey: 'id',
      properties: {
        id: 'string',
        locale: 'string',
        updatedAt: 'date',
      },
    });
  });

  it('persists default-account identity by network instead of on Account records', () => {
    expect(DEFAULT_ACCOUNT_PREFERENCE_SCHEMA).toEqual({
      name: 'DefaultAccountPreferenceEntity',
      primaryKey: 'networkId',
      properties: {
        networkId: 'string',
        accountId: 'string',
        updatedAt: 'date',
      },
    });
    expect(ACCOUNT_SCHEMA.properties).not.toHaveProperty('defaultAccountId');
  });

  it('persists History cache as a replaceable normalized snapshot blob', () => {
    expect(HISTORY_CACHE_SNAPSHOT_SCHEMA).toEqual({
      name: 'HistoryCacheSnapshotEntity',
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
    });
    expect(HISTORY_CACHE_SNAPSHOT_SCHEMA.properties).not.toHaveProperty('cursor');
    expect(HISTORY_CACHE_SNAPSHOT_SCHEMA.properties).not.toHaveProperty('acceptedCursors');
    expect(HISTORY_CACHE_SNAPSHOT_SCHEMA.properties).not.toHaveProperty('rawHorizon');
  });

  it('persists only public pending-submission recovery metadata', () => {
    expect(PENDING_SUBMISSION_SCHEMA).toEqual({
      name: 'PendingSubmissionEntity',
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
    });

    for (const forbidden of [
      'transactionXdr',
      'signedTransactionXdr',
      'passphrase',
      'secret',
      'mnemonic',
      'walletUnlockKey',
      'signature',
    ]) {
      expect(PENDING_SUBMISSION_SCHEMA.properties).not.toHaveProperty(forbidden);
    }
  });
});
