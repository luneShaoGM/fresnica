import { createWalletReviewAuthentication } from '@capabilities/transaction/walletReviewAuthentication';
import { createWholeTransactionProtectionGate } from '@capabilities/application-security/wholeTransactionProtectionGate';
import { createContractAssets, type ContractAssets } from '@capabilities/assets/contractAssets';
import { createStellarContractTokenReader } from '@platform/stellar/StellarContractTokenReader';
import { RealmContractAssetStore } from '@platform/persistence/realm/RealmContractAssetStore';
import { createDappRecentHistory, type DappRecentHistory } from '../capabilities/dapp-interaction/dappRecentHistory';
import { RealmDappRecentRepository } from '../platform/persistence/realm/RealmDappRecentRepository';
import { createMarkets, type Markets } from '../capabilities/markets/createMarkets';
import { StellarMarketGateway } from '../platform/stellar/StellarMarketGateway';
import { validateStellarSecretChecksum } from '../platform/stellar/validateStellarSecretChecksum';
import { horizonReadJson } from '../platform/stellar/horizonReadHttp';
import { createSecuritySettings, type SecuritySettings } from '@capabilities/application-security/securitySettings';
import { setScreenCaptureProtection } from '@platform/system/screenCaptureProtection';
import {
  createThemeImageSelection,
  type ThemeImageSelection,
} from '@capabilities/preferences/createThemeImageSelection';
import { pickImagePalette, cancelImagePalette } from '@platform/system/presentationPreferences';
import type { XlmQuotePort } from '@capabilities/valuation/xlmQuote';
import { createCoinGeckoXlmQuotes } from '@platform/valuation/CoinGeckoXlmQuotes';
import {
  createGeneralPreferences,
  type GeneralPreferenceController,
} from '@capabilities/preferences/generalPreferences';
import {
  openGeneralPreferences,
  RealmGeneralPreferenceStore,
  RealmSecurityPreferenceStore,
} from '@platform/persistence/realm/RealmGeneralPreferenceStore';
import type { PendingSubmissionRecord, TerminalConflict } from '@capabilities/transaction/pendingSubmission';
import type { RecoveryManagementDependencies } from '../capabilities/application-security/recoveryManagement';
import { createSessionAuthentication } from '../platform/system/sessionAuthentication';
import {
  createApplicationSession,
  type ApplicationSession,
  type NetworkAccessContinuation,
} from './applicationSession';
import { createNetworkAccountRepository } from '../capabilities/account/createNetworkAccountRepository';
import { createWalletSelectionPreferences } from './createWalletSelectionPreferences';
import { selectSavedPendingAccount } from './navigation/accountSelection';
import type { PendingMnemonicDraft } from '@capabilities/account/pendingMnemonicDraft';
import type { AccountRecord } from '@capabilities/account/types';
import { createNetworkSettings, type NetworkSettings } from '../capabilities/network/createNetworkSettings';
import {
  DEFAULT_NETWORK_PREFERENCES,
  NETWORKS,
  selectedNetwork,
  validateNetworkPreferences,
  type NetworkId,
  type NetworkProfile,
} from '../capabilities/network/networkPreferences';
import {
  openNetworkPreferences,
  RealmNetworkPreferenceStore,
} from '../platform/persistence/realm/RealmNetworkPreferenceStore';
import { createServiceSession } from './network/createServiceSession';
import type { ContactBook } from '../features/contacts/contactBook';
import { RealmContactStore } from '../platform/persistence/realm/RealmContactStore';
import { copyPublicText } from '../platform/system/copyPublicText';
import type { AssetCatalogPort } from '../capabilities/trustline/curatedAssetCatalog';
import { createAccountAvatarPort, type AccountAvatarPort } from '../capabilities/contacts/AccountAvatars';
import type { TokenIconPort } from '../capabilities/assets/TokenIcons';
import { createNativeSafePublicTransport } from '../platform/assets/NativeSafePublicTransport';
import { createTokenMetadataPort } from '../platform/assets/TokenMetadataResolver';
import { createTokenIconPort } from '../platform/assets/TokenIconPort';
import {
  createNativeAccountAvatarCache,
  createNativeDappIconCache,
  createNativeTokenIconCache,
} from '../platform/assets/NativeTokenIconCache';
import { RealmTokenMetadataRepository } from '../platform/persistence/realm/RealmTokenMetadataRepository';
import { createHttpAssetCatalog } from '../platform/assets/HttpAssetCatalog';
import { createCachedAssetCatalog } from '../platform/assets/CachedAssetCatalog';
import { createNodeReadSession, type NodeReadSession } from './readModels/createNodeReadSession';
import { createHorizonPublicReadGateway } from '../platform/stellar/HorizonPublicReadGateway';
import { createHorizonClaimableGateway } from '../platform/stellar/HorizonClaimableGateway';
import { createClaimableProduct, type ClaimableProduct } from '../capabilities/claimable/createClaimableProduct';
import type { ClaimableTransactionDependencies } from '../capabilities/claimable/claimableTransaction';
import { RealmOrderCache } from '../platform/persistence/realm/RealmOrderCache';
import { RealmClaimableCacheStore } from '../platform/persistence/realm/RealmClaimableCacheStore';
import { bindNodeAccountEffects } from './readModels/bindNodeAccountEffects';
import { startPostSubmitReadConvergence } from './readModels/startPostSubmitReadConvergence';
import { createForegroundAccountSync, type ForegroundAccountSync } from './readModels/createForegroundAccountSync';
import { createHorizonAccountEffects } from '../platform/stellar/HorizonAccountEffects';
import { NativeModules, Platform } from 'react-native';
import { bindQualifiedAndroidReviewedTransactionBiometrics } from '../platform/fresnica/native/reviewedTransactionBiometrics';

import { createLedgerReadRuntime, type LedgerReadRuntime } from './readModels/LedgerReadRuntime';
import { createDisplayReadGateway } from './readModels/createDisplayReadGateway';

import { APP_CONFIG } from './config/appConfig';
import { SessionLogger } from './diagnostics/SessionLogger';
import type { AccountSelectionPreferenceStore } from './accountSelectionPreferences';
import {
  createLedgerReadInvalidationStore,
  type LedgerReadInvalidationStore,
} from './readModels/LedgerReadInvalidationStore';
import {
  createTransactionReconciliationCoordinator,
  type TransactionReconciliationCoordinator,
} from './transaction/TransactionReconciliationCoordinator';
import type { OnboardingProvisioningDependencies } from '../features/onboarding/runOnboardingProvisioning';
import { enrollReviewedSigning, isReviewedSigningConsentCurrent, reviewedSignerEnrollments, type ApplicationSecurityDependencies } from '../capabilities/application-security/systemAuth';
import type { BalanceProductDependencies } from '../capabilities/balance/BalanceCacheHydration';
import type { FriendbotDependencies } from '../capabilities/network/fundTestnetAccountWithFriendbot';
import type { DappCatalogPort } from '../capabilities/dapp-catalog/catalog';
import type { DappPermissionStore } from '../capabilities/dapp-interaction/dappPermissionStore';
import type { AccountOrderDependencies } from '../capabilities/account/accountOrder';
import type { AccountVisibilityDependencies } from '../capabilities/account/accountVisibility';
import type { DeleteLocalAccountDependencies } from '../capabilities/account/deleteLocalAccount';
import type { RenameAccountDependencies } from '../capabilities/account/renameAccount';
import type { HistoryProductDependencies } from '../capabilities/history/HistoryCacheHydration';
import type { SendProductDependencies } from '../features/send/sendProductFlow';
import type { SwapPreviewProductDependencies } from '../features/swap/swapPreviewProductFlow';
import type { SwapSubmissionProductDependencies } from '../features/swap/swapSubmissionProductFlow';
import type { TrustlineProductDependencies } from '../features/trustlines/trustlineProductFlow';
import type { RequestProductDependencies } from '../features/request/requestProductFlow';
import { ReactNativeFresnicaSdk, loadNativeFresnicaModule } from '../platform/fresnica/native';
import {
  RealmAccountSignerRepository,
  RealmBalanceCacheRepository,
  RealmDappCatalogRepository,
  RealmDappDetailCacheRepository,
  RealmCuratedSourceCacheRepository,
  RealmDappPermissionStore,
  RealmDefaultAccountPreferenceStore,
  RealmHistoryCacheRepository,
  RealmLocalePreferenceStore,
  RealmPendingSubmissionRepository,
  createRealmRecordId,
  openWalletRealm,
} from '../platform/persistence/realm';
import { StellarFriendbotGateway } from '../platform/stellar/StellarFriendbotGateway';
import type { LoadDappCancellationSnapshot } from '../capabilities/dapp-interaction/dappCancellationSnapshot';
import { readHorizonDappCancellationSnapshot } from '../platform/stellar/readHorizonDappCancellationSnapshot';
import { StellarSdkGateway } from '../platform/stellar/StellarSdkGateway';
import { StellarPathPaymentSdkGateway } from '../platform/stellar/StellarPathPaymentSdkGateway';
import { reactNativeExternalUrlOpener, type ExternalUrlOpener } from '../platform/system/externalUrl';
import { reactNativeRequestIngress } from '../platform/system/requestIngress';
import { reactNativeRequestOutput } from '../platform/system/requestOutput';
import { createFchainCatalog } from '../platform/dapps/loadFchainCatalog';
import { createFchainDappPublicMedia } from '../platform/dapps/FchainDappPublicMedia';

export type AccountManagementDependencies = RenameAccountDependencies &
  AccountVisibilityDependencies &
  AccountOrderDependencies &
  DeleteLocalAccountDependencies;

export type AppServices = Readonly<{
  diagnostics: SessionLogger;
  generalPreferences?: GeneralPreferenceController;
  securitySettings?: SecuritySettings;
  themeImageSelection?: ThemeImageSelection;
  xlmQuotes?: XlmQuotePort;
  contractAssets?: ContractAssets;
  applicationSession?: ApplicationSession;
  networkProfile: NetworkProfile;
  networkSettings?: NetworkSettings;
  accountManagement: AccountManagementDependencies;
  onboarding: OnboardingProvisioningDependencies;
  security: ApplicationSecurityDependencies;
  recoveryManagement?: RecoveryManagementDependencies;
  balance: BalanceProductDependencies;
  friendbot: FriendbotDependencies;
  send: SendProductDependencies;
  swapPreview: SwapPreviewProductDependencies;
  swapExecution: SwapSubmissionProductDependencies;
  history: HistoryProductDependencies;
  activitySubmissions?: Readonly<{
    read: (account: AccountRecord) => readonly PendingSubmissionRecord[];
    subscribe: (account: AccountRecord, listener: () => void) => () => void;
  }>;
  trustline: TrustlineProductDependencies;
  markets?: Markets;
  dappCancellationSnapshot?: LoadDappCancellationSnapshot;
  claimables: ClaimableProduct;
  claimableTransaction: ClaimableTransactionDependencies;
  request: RequestProductDependencies;
  contacts: ContactBook;
  dappCatalog: DappCatalogPort;
  dappRecent: DappRecentHistory;
  dappPermissions: DappPermissionStore;
  assetCatalog: AssetCatalogPort;
  tokenIcons: TokenIconPort;
  accountAvatars?: AccountAvatarPort;
  copyPublicText: (text: string) => Promise<void>;
  transactionRecovery: TransactionReconciliationCoordinator;
  ledgerReadInvalidation: LedgerReadInvalidationStore;
  ledgerReadRuntime: LedgerReadRuntime;
  foregroundAccountSync: ForegroundAccountSync;
  nodeReadSession: NodeReadSession;
  localePreferences: RealmLocalePreferenceStore;
  accountSelectionPreferences: AccountSelectionPreferenceStore;
  selectPendingAccount: (draft: PendingMnemonicDraft) => AccountRecord[];
  externalUrl: ExternalUrlOpener;
  close: () => void;
}>;

export type CreateAppServicesOptions = Readonly<{
  realmPath?: string;
  fixedNetwork?: NetworkId;
  // The App owner must close the retired services after its screens unmount.
  onNetworkChanged?: (continuation?: NetworkAccessContinuation) => void;
  networkAccessContinuation?: NetworkAccessContinuation;
}>;

// A changing network can rebuild the runtime before an old native signature settles.
const wholeTransactionProtection = createWholeTransactionProtectionGate();

export async function createAppServices(options: CreateAppServicesOptions = {}): Promise<AppServices> {
  const diagnostics = new SessionLogger();
  const realm = await openWalletRealm(options.realmPath === undefined ? {} : { path: options.realmPath });

  const session = createServiceSession();
  let closeReadRecovery = () => {};
  let closePreferences = () => {};
  let closeGeneralPreferences = () => {};
  let closeThemeImageSelection = () => {};
  let closeXlmQuotes = () => {};
  let stopSettingsLifecycle = () => {};
  let closeDappCatalog = () => {};
  let closeAssetCatalog = () => {};
  let closeTokenIcons = () => {};
  let closeAccountAvatars = () => {};
  let closeApplicationSession = () => {};
  let closeSecuritySettings = () => {};
  let continueApplicationAccess: () => NetworkAccessContinuation | undefined = () => undefined;
  let stopIconPrivacySync = () => {};
  let closeDappPermissions = () => {};
  let closeClaimables = () => {};
  let networkSettings: NetworkSettings | undefined;
  let retired = false;
  let closed = false;
  const retire = () => {
    if (retired) return;
    retired = true;
    session.close();
    closeThemeImageSelection();
    closeSecuritySettings();
    closeApplicationSession();
    closeDappCatalog();
    closeXlmQuotes();
    closeAssetCatalog();
    stopIconPrivacySync();
    closeAccountAvatars();
    closeTokenIcons();
    closeDappPermissions();
    closeClaimables();
    networkSettings?.close();
    stopSettingsLifecycle();
    closeReadRecovery();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    retire();
    closePreferences();
    closeGeneralPreferences();
    realm.close();
  };
  const restartNetworkSession = () => {
    const continuation = options.onNetworkChanged ? continueApplicationAccess() : undefined;
    // Retire authority immediately; the App owner disposes Realm after its old screens unmount.
    retire();
    if (options.onNetworkChanged) options.onNetworkChanged(continuation);
    else close();
  };
  try {
    const generalRealm = await openGeneralPreferences(realm.path);
    const generalPreferences = createGeneralPreferences(
      new RealmGeneralPreferenceStore(generalRealm),
      session.assertOpen,
    );
    closeGeneralPreferences = () => {
      generalPreferences.close();
      generalRealm.close();
    };
    const nativeModule = loadNativeFresnicaModule(NativeModules);
    const storedAccounts = new RealmAccountSignerRepository(realm);
    const nativeSdk = new ReactNativeFresnicaSdk(nativeModule);
    let permitsReviewedSigning: () => boolean | Promise<boolean> = () => false;
    const readReviewedReceipt = nativeModule.getReviewedSigningEnrollmentReceipt?.bind(nativeModule);
    const registerReviewedSigners = nativeModule.registerSignersSystemAuth?.bind(nativeModule);
    const initializeFirstReviewedDomain = nativeModule.initializeReviewedSigningDomainIfAbsent?.bind(nativeModule);
    const reviewedSigning = !options.fixedNetwork
      ? bindQualifiedAndroidReviewedTransactionBiometrics(
          nativeModule,
          Platform.OS,
          NativeModules.SessionAuthentication,
          () => permitsReviewedSigning(),
          __DEV__ === true,
        )
      : undefined;
    const rawSdk = session.bind(
      options.fixedNetwork ? nativeSdk : wholeTransactionProtection.bind(nativeSdk, storedAccounts, reviewedSigning),
      true,
    );
    const deviceAuth = createSessionAuthentication();
    const securitySettings = createSecuritySettings({
      deviceAuth,
      repository: storedAccounts,
      sdk: rawSdk,
      store: new RealmSecurityPreferenceStore(generalRealm),
      assertOpen: session.assertOpen,
      getAccess: () => applicationSession.getSnapshot(),
      developerMode: () => networkSettings?.getSnapshot().preferences.developerMode === true,
      applyScreenProtection: setScreenCaptureProtection,
      isReviewedSigningCurrent: async () => permitsReviewedSigning(),
      readRotatedReviewedSigningReceipt: reviewedSigning && readReviewedReceipt
        ? () => readReviewedReceipt(reviewedSignerEnrollments(storedAccounts))
        : undefined,
      enrollReviewedSigning: reviewedSigning && registerReviewedSigners && readReviewedReceipt && initializeFirstReviewedDomain
        ? (appPassphrase, reason, assertCurrent) => enrollReviewedSigning(
            { repository: storedAccounts, sdk: rawSdk, wholeTransactionProtection },
            { appPassphrase, reason },
            assertCurrent,
            registerReviewedSigners,
            readReviewedReceipt,
            initializeFirstReviewedDomain,
          )
        : undefined,
    });
    const currentSigningConsent = () => {
      const access = applicationSession.getSnapshot();
      const snapshot = securitySettings.getSnapshot();
      return access.foreground && !access.locked && snapshot.biometricTransactionSigning
        ? snapshot.reviewedSigningEnrollmentReceipt : undefined;
    };
    permitsReviewedSigning = readReviewedReceipt
      ? () => isReviewedSigningConsentCurrent(storedAccounts, currentSigningConsent, readReviewedReceipt)
      : () => false;
    const applicationSession: ApplicationSession = createApplicationSession(
      {
        sdk: rawSdk,
        repository: storedAccounts,
        sessionAuthentication: deviceAuth,
        getSecurityPreferences: securitySettings.getSnapshot,
      },
      undefined,
      options.networkAccessContinuation,
    );
    let stopScreenNetwork = () => {};
    const stopSecurityPolicy = securitySettings.subscribe(applicationSession.refreshSecurityPreferences);
    const syncScreenProtection = () => {
      const access = applicationSession.getSnapshot();
      const required =
        securitySettings.getSnapshot().screenCaptureProtection ||
        !access.foreground ||
        access.locked ||
        networkSettings?.getSnapshot().preferences.developerMode !== true;
      setScreenCaptureProtection(required).catch(() => undefined);
    };
    const stopScreenAccess = applicationSession.subscribe(syncScreenProtection);
    const stopScreenPreferences = securitySettings.subscribe(syncScreenProtection);
    closeSecuritySettings = () => {
      stopScreenNetwork();
      stopSecurityPolicy();
      stopScreenAccess();
      stopScreenPreferences();
      securitySettings.close();
      setScreenCaptureProtection(true).catch(() => undefined);
    };
    const themeImageSelection = createThemeImageSelection({
      preferences: generalPreferences,
      pickPalette: pickImagePalette,
      cancelPalette: cancelImagePalette,
      getAccess: applicationSession.getSnapshot,
      subscribeAccess: applicationSession.subscribe,
      assertOpen: session.assertOpen,
    });
    closeThemeImageSelection = themeImageSelection.close;
    continueApplicationAccess = applicationSession.continueAcrossNetworkChange;
    closeApplicationSession = applicationSession.close;
    // Explicit fixed-network carriers retain their existing helper contract.
    const sdk = options.fixedNetwork ? rawSdk : session.bind(applicationSession.bindSensitive(rawSdk));
    const localePreferences = new RealmLocalePreferenceStore(realm);
    const storedSelectionPreferences = new RealmDefaultAccountPreferenceStore(realm);
    const dappPermissions = new RealmDappPermissionStore(realm);
    closeDappPermissions = () => dappPermissions.close();
    const pendingSubmissions = new RealmPendingSubmissionRepository(realm);
    const historyCache = new RealmHistoryCacheRepository(realm);
    const balanceCache = new RealmBalanceCacheRepository(realm);
    const ledgerReadInvalidation = createLedgerReadInvalidationStore();
    const ledgerReadRuntime = createLedgerReadRuntime();
    const recovery = Object.freeze({
      onTerminalConflict: (details: TerminalConflict) => diagnostics.warn('transaction-terminal-conflict', { details }),
      repository: pendingSubmissions,
      readInvalidation: ledgerReadInvalidation,
      now: () => new Date(),
    });
    const preferencesRealm = options.fixedNetwork ? undefined : await openNetworkPreferences(realm.path);
    closePreferences = () => preferencesRealm?.close();
    const preferences = preferencesRealm ? new RealmNetworkPreferenceStore(preferencesRealm) : undefined;
    const storedPreferences = preferences?.load();
    const previousPreferences = storedPreferences ?? {
      ...DEFAULT_NETWORK_PREFERENCES,
      selectionConfirmed:
        options.fixedNetwork !== undefined ||
        (storedAccounts.listAccounts().length === 0 && pendingSubmissions.listUnresolved().length === 0),
    };
    const retainedTestnet = storedAccounts.listAccounts().some(account => account.networkId === 'stellar-testnet');
    const revokeSelectedTestnet =
      !options.fixedNetwork &&
      !previousPreferences.developerMode &&
      previousPreferences.networkId === 'stellar-testnet' &&
      !retainedTestnet;
    // Never abandon unresolved recovery in an accountless legacy partition.
    if (revokeSelectedTestnet && pendingSubmissions.listUnresolved('stellar-testnet').length > 0)
      throw new Error('pending-submission');
    const initialPreferences = validateNetworkPreferences({
      ...previousPreferences,
      retainedTestnet,
      ...(revokeSelectedTestnet
        ? {
            networkId: 'stellar-mainnet',
            selectionConfirmed: false,
            endpoints: { ...previousPreferences.endpoints, 'stellar-mainnet': NETWORKS['stellar-mainnet'].horizonUrl },
          }
        : {}),
    });
    if (
      preferences &&
      storedPreferences &&
      ((storedPreferences.retainedTestnet === true) !== retainedTestnet || revokeSelectedTestnet)
    ) {
      preferences.save(initialPreferences);
    }
    const networkProfile = options.fixedNetwork ? NETWORKS[options.fixedNetwork] : selectedNetwork(initialPreferences);
    const network = Object.freeze({ id: networkProfile.id, networkPassphrase: networkProfile.networkPassphrase });
    const repository = createNetworkAccountRepository(storedAccounts, network.id);
    const usableRepository = createNetworkAccountRepository(storedAccounts, network.id, true);
    const accountSelectionPreferences = createWalletSelectionPreferences(storedSelectionPreferences, usableRepository);
    const stellarGateway = session.bind(
      new StellarSdkGateway({ network, horizonUrl: networkProfile.horizonUrl }),
      new Set(['submitTransaction']),
    );
    const publicReads = createHorizonPublicReadGateway();
    const claimableReads = createHorizonClaimableGateway();
    const readInactivePendingMnemonicDraft = async (address: string, accountId: string) => {
      const runtime = ledgerReadRuntime.getSnapshot();
      const hasUnresolved = () => pendingSubmissions.listUnresolved().some(record => record.accountId === accountId);
      if (!runtime.foreground || runtime.connectivity === 'offline' || hasUnresolved()) return false;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      try {
        // The same Classic key is valid on both supported networks. Use the
        // fixed authority for this destructive check, never an arbitrary custom node.
        const checks = await Promise.all(Object.values(NETWORKS).map(async profile =>
          await publicReads.probe(profile.horizonUrl, controller.signal) === profile.networkPassphrase &&
          (await publicReads.loadAccountBalances(profile.horizonUrl, address, controller.signal)).status === 'inactive',
        ));
        return !controller.signal.aborted && checks.every(Boolean) && !hasUnresolved();
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
        controller.abort();
      }
    };
    const nodeReadSession = createNodeReadSession({
      endpoint: networkProfile.horizonUrl,
      networkPassphrase: network.networkPassphrase,
      runtime: ledgerReadRuntime,
      probe: publicReads.probe,
      onState: snapshot => {
        diagnostics.info('node-read-state', {
          details: { phase: snapshot.phase, generation: snapshot.generation, failure: snapshot.failure },
        });
        // Checking has no usable network result yet. Invalidate on a verified
        // generation or a definitive fault, rather than starting reads too early.
        if (['healthy', 'cooldown', 'wrong-network'].includes(snapshot.phase)) {
          for (const account of usableRepository.listAccounts()) {
            if (!account.hidden && account.networkId === network.id)
              ledgerReadInvalidation.refresh({ networkId: network.id, accountId: account.id, reason: 'node-recovery' });
          }
        }
      },
    });
    closeReadRecovery = () => nodeReadSession.close();
    const getAccountReadRevisions = (address: string) =>
      usableRepository
        .listAccounts()
        .filter(account => account.networkId === network.id && account.address === address)
        .map(account => [account.id, ledgerReadInvalidation.getRevision(network.id, account.id)] as const);
    const contractAssetStore = new RealmContractAssetStore(realm);
    const contractAssets = createContractAssets({
      reader: session.bind(createStellarContractTokenReader(network)),
      store: contractAssetStore,
      repository: usableRepository,
      assertOpen: session.assertOpen,
      now: Date.now,
    });
    const claimableCache = new RealmClaimableCacheStore(realm);
    const claimables = createClaimableProduct({
      networkId: network.id,
      cache: claimableCache,
      now: () => Date.now(),
      getRevision: account => {
        const revisions = getAccountReadRevisions(account.address);
        // Persisted snapshots start at revision zero in each new product instance.
        return revisions.every(([, value]) => value === 0) ? 0 : JSON.stringify(revisions);
      },
      isAccountCurrent: account => {
        const current = usableRepository.getAccount(account.id);
        return (
          current?.address === account.address &&
          current.identityKind === 'classic' &&
          current.networkId === network.id &&
          !current.hidden
        );
      },
      read: {
        page: (address, cursor) =>
          nodeReadSession.run((signal, endpoint) => claimableReads.page(endpoint, address, cursor, signal)),
        byId: (address, id) =>
          nodeReadSession.run((signal, endpoint) => claimableReads.byId(endpoint, id, address, signal)),
      },
    });
    closeClaimables = claimables.close;
    const displayReadGateway = createDisplayReadGateway({
      gateway: {
        loadAccountBalances: address =>
          nodeReadSession.run((signal, endpoint) => publicReads.loadAccountBalances(endpoint, address, signal)),
        loadAccountOperations: input =>
          nodeReadSession.run((signal, endpoint) => publicReads.loadAccountOperations(endpoint, input, signal)),
        loadOperationEffects: input =>
          nodeReadSession.run((signal, endpoint) => publicReads.loadOperationEffects(endpoint, input, signal)),
        loadOperation: input =>
          nodeReadSession.run((signal, endpoint) => publicReads.loadOperation(endpoint, input, signal)),
      },
      runtime: ledgerReadRuntime,
      getAccountRevision: address => JSON.stringify(getAccountReadRevisions(address)),
    });
    // Send, Swap and Markets use independent exact-review tickets.
    const walletAuthentication = createWalletReviewAuthentication(sdk, usableRepository, network,
      () => securitySettings.getSnapshot().biometricTransactionSigning === true);
    const passphraseOnlyAuthentication = createWalletReviewAuthentication(sdk, usableRepository, network, () => false);
    const markets = createMarkets({
      walletAuthentication,
      orderCache: session.bind(new RealmOrderCache(realm)),
      network,
      repository: usableRepository,
      sdk,
      recovery,
      now: () => Date.now(),
      monotonic: () => performance.now(),
      gateway: session.bind(
        new StellarMarketGateway(
          network,
          stellarGateway,
          path => nodeReadSession.run((signal, endpoint) => horizonReadJson(endpoint + path, signal)),
          networkProfile.horizonUrl,
        ),
        new Set(['submitTransaction']),
      ),
    });
    const pathPaymentGateway = session.bind(
      new StellarPathPaymentSdkGateway({
        network,
        horizonUrl: networkProfile.horizonUrl,
      }),
    );
    const quoteClock = Object.freeze({
      nowUnixMs: () => Date.now(),
      nowMonotonicMs: () => performance.now(),
    });
    const friendbotGateway = session.bind(new StellarFriendbotGateway(APP_CONFIG.network.friendbotUrl));
    const transactionRecovery = createTransactionReconciliationCoordinator({
      gateway: {
        loadTransactionOutcome: hash =>
          nodeReadSession.run((signal, endpoint) => publicReads.loadTransactionOutcome(endpoint, hash, signal)),
      },
      ...recovery,
      networkId: network.id,
      onRunStart: reason =>
        diagnostics.info('transaction-reconciliation-start', { details: { reason, networkId: network.id } }),
      onRunFailure: (reason, error) =>
        diagnostics.warn('transaction-reconciliation-failed', { details: { reason, networkId: network.id, error } }),
    });

    const foregroundAccountSync = createForegroundAccountSync({
      networkId: network.id,
      runtime: ledgerReadRuntime,
      invalidation: ledgerReadInvalidation,
      effects: bindNodeAccountEffects(nodeReadSession, createHorizonAccountEffects),
      confirmMissing: async address =>
        (await nodeReadSession.run((signal, endpoint) => publicReads.loadAccountBalances(endpoint, address, signal)))
          .status === 'inactive',
      node: nodeReadSession,
      onFailure: () => diagnostics.warn('account-effects-probe-failed'),
      isReading: displayReadGateway.hasPendingReads,
    });

    closeReadRecovery = () => {
      foregroundAccountSync.close();
      nodeReadSession.close();
    };
    const stopPostSubmitReadConvergence = startPostSubmitReadConvergence({
      networkId: network.id,
      runtime: ledgerReadRuntime,
      node: nodeReadSession,
      invalidation: ledgerReadInvalidation,
      pending: pendingSubmissions,
      coordinator: transactionRecovery,
      balance: { gateway: displayReadGateway, networkId: network.id, cache: balanceCache, now: () => new Date() },
      history: { gateway: displayReadGateway, networkId: network.id, cache: historyCache, now: () => new Date() },
      getAccount: id => usableRepository.getAccount(id),
      onComplete: result => diagnostics.info('post-submit-read-completed', { details: { result } }),
    });

    closeReadRecovery = () => {
      stopPostSubmitReadConvergence();
      foregroundAccountSync.close();
      nodeReadSession.close();
    };
    if (preferences) {
      networkSettings = createNetworkSettings({
        store: preferences,
        initial: initialPreferences,
        probe: publicReads.probe,
        isForeground: () => ledgerReadRuntime.getSnapshot().foreground,
        assertCanSwitch: target => {
          session.assertIdle();
          if (
            !initialPreferences.selectionConfirmed &&
            pendingSubmissions.listUnresolved().some(record => record.networkId !== target)
          )
            throw new Error('pending-submission');
          if (repository.listSigners().some(signer => signer.backupState === 'pending'))
            throw new Error('pending-backup');
          if (target !== network.id && pendingSubmissions.listUnresolved(network.id).length > 0)
            throw new Error('pending-submission');
        },
        restart: restartNetworkSession,
      });
      stopScreenNetwork = networkSettings.subscribe(syncScreenProtection);
      syncScreenProtection();
      stopSettingsLifecycle = ledgerReadRuntime.subscribe(() => {
        if (!ledgerReadRuntime.getSnapshot().foreground) networkSettings?.cancel();
      });
    }
    const directory = createFchainCatalog({
      cache: new RealmDappCatalogRepository(realm),
      networkId: networkProfile.id,
      trustLiveDirectory: true,
    });
    const publicMedia = createFchainDappPublicMedia({
      cache: new RealmDappDetailCacheRepository(realm),
      initialEnabled: initialPreferences.externalDappLogosEnabled !== false,
      diskCache:
        networkSettings &&
        createNativeDappIconCache(() => networkSettings?.getSnapshot().preferences.dappLogoCacheEpoch ?? 0),
      networkId: networkProfile.id,
      transport: createNativeSafePublicTransport(),
    });
    const syncDappIconRuntime = () => {
      const runtime = ledgerReadRuntime.getSnapshot();
      publicMedia.setIconsReadable(runtime.foreground && runtime.connectivity !== 'offline');
    };
    syncDappIconRuntime();
    const stopDappIconRuntime = ledgerReadRuntime.subscribe(syncDappIconRuntime);
    const dappRecent = createDappRecentHistory(new RealmDappRecentRepository(realm), networkProfile.id);
    const dappCatalog: DappCatalogPort = {
      load: directory.load,
      readCached: directory.readCached,
      readReusable: directory.readReusable,
      isTrustedLiveEntry: entry => directory.isTrustedLiveEntry?.(entry) === true,
      publicMedia,
    };
    closeDappCatalog = () => {
      stopDappIconRuntime();
      dappRecent.close();
      directory.close();
      publicMedia.close();
    };
    const contactStore = new RealmContactStore(realm);
    const guardedContacts = session.bind(contactStore);
    const assetCatalog = createCachedAssetCatalog({
      networkId: networkProfile.id,
      http: createHttpAssetCatalog(),
      cache: new RealmCuratedSourceCacheRepository(realm),
    });
    closeAssetCatalog = assetCatalog.close;
    const xlmQuotes = createCoinGeckoXlmQuotes(createNativeSafePublicTransport());
    closeXlmQuotes = xlmQuotes.close;
    const publicAssetTransport = createNativeSafePublicTransport();
    const tokenMetadata = createTokenMetadataPort({
      networkId: networkProfile.id,
      networkPassphrase: network.networkPassphrase,
      horizonUrl: networkProfile.horizonUrl,
      catalog: assetCatalog,
      cache: new RealmTokenMetadataRepository(realm),
      transport: publicAssetTransport,
    });
    const tokenIcons = createTokenIconPort({
      networkId: networkProfile.id,
      metadata: tokenMetadata,
      catalog: assetCatalog,
      transport: publicAssetTransport,
      initialEnabled: initialPreferences.externalTokenImagesEnabled !== false,
      diskCache:
        networkSettings &&
        createNativeTokenIconCache(
          operation => diagnostics.debug(`token-icon-cache-${operation}-failed`),
          undefined,
          () => networkSettings?.getSnapshot().preferences.tokenIconCacheEpoch ?? 0,
        ),
      onDiagnostic: event => diagnostics.debug(`token-icon-${event}`),
    });
    const syncTokenIconRuntime = () => {
      const runtime = ledgerReadRuntime.getSnapshot();
      tokenIcons.setReadable(runtime.foreground && runtime.connectivity !== 'offline');
    };
    syncTokenIconRuntime();
    const stopTokenIconRuntime = ledgerReadRuntime.subscribe(syncTokenIconRuntime);
    closeTokenIcons = () => {
      stopTokenIconRuntime();
      tokenIcons.close();
    };
    const accountAvatars = createAccountAvatarPort({
      available: publicAssetTransport.available,
      initialEnabled: initialPreferences.externalAccountAvatarsEnabled === true,
      diskCache:
        networkSettings &&
        createNativeAccountAvatarCache(
          network.id,
          () => networkSettings?.getSnapshot().preferences.accountAvatarCacheEpoch ?? 0,
        ),
      loadImage: async (url, signal) => (await publicAssetTransport.readAvatar(url, signal)).dataUri,
    });
    const syncAvatarRuntime = () => {
      const runtime = ledgerReadRuntime.getSnapshot();
      accountAvatars.setReadable(runtime.foreground && runtime.connectivity !== 'offline', runtime.foreground);
    };
    syncAvatarRuntime();
    const stopAvatarRuntime = ledgerReadRuntime.subscribe(syncAvatarRuntime);
    closeAccountAvatars = () => {
      stopAvatarRuntime();
      accountAvatars.close();
    };
    if (networkSettings) {
      const settings = networkSettings;
      stopIconPrivacySync = settings.subscribe(() => {
        const iconPreferences = settings.getSnapshot().preferences;
        accountAvatars.setEnabled(iconPreferences.externalAccountAvatarsEnabled === true);
        tokenIcons.setEnabled(iconPreferences.externalTokenImagesEnabled !== false);
        publicMedia.setIconsEnabled(iconPreferences.externalDappLogosEnabled !== false);
      });
    }
    diagnostics.info('app-services-ready', { details: { networkId: network.id } });

    return {
      applicationSession: options.fixedNetwork ? undefined : applicationSession,
      diagnostics,
      generalPreferences,
      securitySettings,
      themeImageSelection,
      xlmQuotes,
      contractAssets,
      networkProfile,
      networkSettings,
      assetCatalog,
      tokenIcons,
      accountAvatars,
      copyPublicText,
      contacts: {
        store: {
          list: guardedContacts.list,
          save: guardedContacts.save,
          remove: guardedContacts.remove,
          subscribe: contactStore.subscribe,
          getRevision: contactStore.getRevision,
        },
        network,
        isClassicAccountAddress: address => {
          try {
            return stellarGateway.isClassicAccountAddress(address);
          } catch {
            return false;
          }
        },
        createId: () => {
          session.assertOpen();
          return createRealmRecordId();
        },
        copyPublicText: session.bind({ copy: copyPublicText }).copy,
        output: session.bind(reactNativeRequestOutput),
      },
      accountManagement: {
        contractAssets: contractAssetStore,
        repository,
        pendingSubmissions,
        cacheNetworkIds: Object.keys(NETWORKS),
        historyCache,
        balanceCache,
        claimableCache,
        dappPermissions,
        onDeleted: () => {
          if (
            networkSettings?.getSnapshot().preferences.retainedTestnet &&
            !storedAccounts.listAccounts().some(account => account.networkId === 'stellar-testnet')
          ) {
            // Retire before the delete flow can expose onboarding on the old Testnet profile.
            // Reopening derives and persists the new policy from the authoritative account inventory.
            restartNetworkSession();
          }
        },
        now: () => new Date(),
      },
      onboarding: {
        sdk,
        repository,
        createId: () => createRealmRecordId(),
        now: () => new Date(),
        networkId: network.id,
        readInactivePendingMnemonicDraft,
        wholeTransactionProtection,
        validateStellarSecretChecksum,
      },
      recoveryManagement: {
        sdk,
        wholeTransactionProtection,
        retireAfterPassphraseChange: () => {
          applicationSession.retireAfterPassphraseChange();
          const { revision } = applicationSession.getSnapshot();
          return applicationSession.bindSensitive({
            listSigners: () => storedAccounts.listSigners(),
            registerSignerSystemAuth: input => sdk.registerSignerSystemAuth(input),
          }, revision);
        },
        captureReviewedSigningRotation: securitySettings.captureReviewedSigningRotation,
        repository: session.bind(applicationSession.bindSensitive(storedAccounts)),
        hasUnresolvedSubmission: () => pendingSubmissions.listUnresolved().length > 0,
        assertCurrent: () => {
          session.assertOpen();
          const state = applicationSession.getSnapshot();
          if (state.locked || !state.foreground) throw new Error('application-session-locked');
        },
        now: () => new Date(),
      },
      security: {
        sdk,
        repository,
        wholeTransactionProtection,
      },
      balance: {
        cache: balanceCache,
        now: () => new Date(),
        gateway: displayReadGateway,
        networkId: network.id,
        nativeReader: {
          networkId: network.id,
          loadAccountState: address => stellarGateway.loadAccountState(address),
          loadLedgerParameters: () => stellarGateway.loadLedgerParameters(),
        },
      },
      friendbot: {
        gateway: friendbotGateway,
        networkId: network.id,
      },
      send: {
        walletAuthentication,
        gateway: stellarGateway,
        sdk,
        repository: usableRepository,
        recovery,
        network,
      },
      swapPreview: {
        network,
        balance: { gateway: stellarGateway, networkId: network.id },
        quotes: {
          network,
          gateway: pathPaymentGateway,
          isClassicAccountAddress: address => stellarGateway.isClassicAccountAddress(address),
          ...quoteClock,
        },
        prepare: {
          preflight: { network, gateway: stellarGateway, clock: quoteClock },
          transactionGateway: pathPaymentGateway,
        },
      },
      swapExecution: {
        walletAuthentication,
        network,
        gateway: stellarGateway,
        inspector: pathPaymentGateway,
        sdk,
        signerRepository: usableRepository,
        recovery,
        transactionRecovery,
      },
      history: {
        gateway: displayReadGateway,
        networkId: network.id,
        cache: historyCache,
        now: () => new Date(),
      },
      trustline: {
        walletAuthentication: passphraseOnlyAuthentication,
        gateway: stellarGateway,
        sdk,
        repository: usableRepository,
        recovery,
        network,
      },
      markets,
      dappCancellationSnapshot: (owner, ids, signal) => nodeReadSession.run(
        (readSignal, endpoint) => readHorizonDappCancellationSnapshot(endpoint, owner, ids, readSignal),
        signal,
      ),
      claimables,
      claimableTransaction: {
        walletAuthentication: passphraseOnlyAuthentication,
        network,
        reader: claimables,
        gateway: stellarGateway,
        repository: usableRepository,
        sdk,
        recovery,
      },
      request: {
        gateway: stellarGateway,
        network,
        output: reactNativeRequestOutput,
        ingress: reactNativeRequestIngress,
      },
      dappCatalog,
      dappRecent,
      dappPermissions,
      activitySubmissions: {
        read: account => {
          session.assertOpen();
          return account.networkId === network.id
            ? pendingSubmissions.listByAccount(network.id, account.id).filter(record => record.sourceAddress === account.address)
            : [];
        },
        subscribe: (account, listener) => {
          session.assertOpen();
          return account.networkId === network.id
            ? pendingSubmissions.observeAccount(network.id, account.id, listener)
            : () => {};
        },
      },
      transactionRecovery,
      ledgerReadInvalidation,
      ledgerReadRuntime,
      foregroundAccountSync,
      nodeReadSession,
      localePreferences,
      accountSelectionPreferences,
      selectPendingAccount: draft => {
        session.assertOpen();
        const state = applicationSession.getSnapshot();
        if (state.locked || !state.foreground) throw new Error('application-session-locked');
        return selectSavedPendingAccount(draft, {
          repository,
          usableRepository,
          networkId: network.id,
          preferences: accountSelectionPreferences,
          now: new Date(),
          write: commit => realm.write(commit),
        });
      },
      externalUrl: reactNativeExternalUrlOpener,
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}
