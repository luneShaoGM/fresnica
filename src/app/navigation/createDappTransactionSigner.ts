import {
  checkDappPaymentMemo,
  type LoadDappMemoAccount,
} from '../../capabilities/dapp-interaction/checkDappPaymentMemo';
import {
  classifyDappClassicCombination,
  matchesDappClassicReview,
  preflightDappClassicCombination,
} from '../../capabilities/dapp-interaction/dappClassicCombination';
import type { LoadDappCancellationSnapshot } from '../../capabilities/dapp-interaction/dappCancellationSnapshot';
import { parseClaimPredicate } from '../../capabilities/claimable/predicate';
import type { ClaimableProduct } from '../../capabilities/claimable/createClaimableProduct';
import type { AccountSignerRepository } from '../../capabilities/account/AccountSignerRepository';
import type {
  DappTransactionSigner,
  DappTransactionSignResult,
} from '../../capabilities/dapp-interaction/dappTransactionSigner';
import { runDappClassicPreflight } from '../../capabilities/dapp-interaction/runDappClassicPreflight';
import { createReviewAuthenticationAttempt } from '../../capabilities/signing/reviewAuthenticationAttempt';
import { signPreparedDappTransaction } from '../../capabilities/dapp-interaction/signPreparedDappTransaction';
import {
  dappTransactionReviewExpiryMs,
  isDappOfferIntent,
  type DappPathAsset,
} from '../../capabilities/dapp-interaction/dappTransactionIntent';
import type { StellarLedgerParameters, StellarLiquidityPoolState } from '../../capabilities/stellar/types';
import type { Asset, Offer } from '../../capabilities/markets/types';
import { amount, assetKey } from '../../capabilities/stellar/classicAmounts';
import { preflightOffer } from '../../capabilities/sdex/offerPolicy';
import { NETWORKS } from '../../capabilities/network/networkPreferences';
import type { FresnicaSdkPort } from '../../capabilities/ports/FresnicaSdkPort';
import { readDappPoolAssets } from '../../platform/stellar/readDappPool';
import { readReviewableDappTransaction } from '../../platform/stellar/readReviewableDappTransaction';

export function createDappTransactionSigner(dependencies: {
  sdk: FresnicaSdkPort;
  prefersBiometrics?: () => boolean;
  loadMemoAccount: LoadDappMemoAccount;
  loadClaimable?: ClaimableProduct['current'];
  loadLiquidityPool?: (id: string) => Promise<StellarLiquidityPoolState>;
  loadLedgerParameters?: () => Promise<StellarLedgerParameters>;
  loadOwnedOffer?: (accountId: string, offerId: string) => Promise<Offer>;
  loadCancellationSnapshot?: LoadDappCancellationSnapshot;
  repository: AccountSignerRepository;
}): DappTransactionSigner {
  // The view receives an identity-only handle, never protected-signer ciphertext.
  const biometricReviews = new WeakMap<
    object,
    {
      signerId: string;
      publicKey: string;
      envelopeJson: string;
      accountId: string;
      networkPassphrase: string;
      transactionXdrBase64: string;
      attempt: ReturnType<typeof createReviewAuthenticationAttempt>;
    }
  >();
  return async input => {
    const account = dependencies.repository.getAccount(input.accountId);
    if (!account || account.address !== input.accountAddress || account.networkId !== input.networkId) {
      return { status: 'unsupported-signer' };
    }
    if (
      (input.networkId !== 'stellar-mainnet' && input.networkId !== 'stellar-testnet') ||
      input.networkPassphrase !== NETWORKS[input.networkId].networkPassphrase
    )
      return { status: 'invalid' };
    const signer = dependencies.repository
      .listSignersForAccount(account.id)
      .find(item => item.kind === 'protected-software' && item.publicKey === account.address && item.envelopeJson);
    if (!signer?.envelopeJson) return { status: 'unsupported-signer' };

    const intent = readReviewableDappTransaction(input.transactionXdrBase64, input.networkPassphrase, account.address);
    if (!intent) return { status: 'invalid' };
    const classicCombination = classifyDappClassicCombination(intent.source, intent.operations);
    const loadCancellationSnapshot = dependencies.loadCancellationSnapshot;
    const inspectCombination = () =>
      classicCombination &&
      preflightDappClassicCombination(
        classicCombination,
        intent,
        dependencies.loadMemoAccount,
        dependencies.loadLedgerParameters,
        false,
        loadCancellationSnapshot,
      );
    const expiresAt = dappTransactionReviewExpiryMs(intent);
    const notExpired = () => expiresAt === undefined || Date.now() < expiresAt;
    if (!notExpired()) return { status: 'invalid' };
    if (input.phase === 'sign' && (input.reviewedHash !== intent.hash || !current(input.isCurrent))) {
      return { status: 'invalid' };
    }
    let operations = intent.operations;
    const pool = operations.find(op => op.type === 'pool-deposit' || op.type === 'pool-withdraw');
    if (pool) {
      try {
        const state = await dependencies.loadLiquidityPool?.(pool.poolId);
        const assets = state && readDappPoolAssets(state, pool.poolId);
        if (!assets || !notExpired()) return { status: 'invalid' };
        operations = Object.freeze([Object.freeze({ ...pool, assets })]);
      } catch {
        return { status: 'invalid' };
      }
    }
    const createClaim = operations.find(op => op.type === 'create-claimable-balance');
    if (createClaim) {
      try {
        const ledger = await dependencies.loadLedgerParameters?.();
        if (!ledger || !Number.isSafeInteger(ledger.baseReserveStroops) || ledger.baseReserveStroops <= 0) {
          return { status: 'invalid' };
        }
        // Standalone creation has no sponsorship operation: the selected source covers each claimant.
        const reserveXlm = amount(BigInt(ledger.baseReserveStroops) * BigInt(createClaim.claimants.length));
        if (!notExpired() || (input.phase === 'sign' && input.reviewedClaimableReserveXlm !== reserveXlm)) {
          return { status: 'invalid' };
        }
        operations = Object.freeze([Object.freeze({ ...createClaim, reserveXlm })]);
      } catch {
        return { status: 'invalid' };
      }
    }
    const claim = operations.find(op => op.type === 'claim-balance');
    if (claim) {
      try {
        const current = await dependencies.loadClaimable?.(account, claim.balanceId);
        if (
          !current ||
          current.id !== claim.balanceId ||
          current.claimant !== account.address ||
          parseClaimPredicate(current.predicate)?.kind !== 'always'
        )
          return { status: 'invalid' };
        const asset =
          current.asset.kind === 'credit'
            ? Object.freeze({ code: current.asset.code, issuer: current.asset.issuer })
            : Object.freeze({ code: 'XLM' });
        const credit = Object.freeze({ amount: current.amount, asset });
        if (
          input.phase === 'sign' &&
          (input.reviewedClaim?.balanceId !== claim.balanceId ||
            JSON.stringify(input.reviewedClaim.credit) !== JSON.stringify(credit))
        )
          return { status: 'invalid' };
        operations = Object.freeze([Object.freeze({ ...claim, credit })]);
      } catch {
        return { status: 'invalid' };
      }
    }
    const offer = classicCombination?.kind === 'order-cancel-batch' ? undefined : intent.operations.find(isDappOfferIntent);
    let reviewedOffer: Offer | undefined;
    if (offer) {
      try {
        if (!dependencies.loadLedgerParameters) return { status: 'offer-preflight-failed' };
        const trustline = intent.operations.find(operation => operation.type === 'change-trust');
        const lookupAddress = trustline?.assetIssuer ?? account.address;
        if (
          trustline &&
          (offer.buying.code !== trustline.assetCode ||
            offer.buying.issuer !== trustline.assetIssuer ||
            lookupAddress === account.address)
        )
          return { status: 'offer-preflight-failed' };

        const [firstRead, ledger] = await Promise.all([
          dependencies.loadMemoAccount(lookupAddress),
          dependencies.loadLedgerParameters(),
        ]);
        if (
          firstRead.status !== 'active' ||
          firstRead.account.address !== lookupAddress ||
          (trustline && firstRead.account.flags.authRequired)
        )
          return { status: 'offer-preflight-failed' };

        // Read the source account last so a line created during the issuer lookup blocks signing.
        const source = trustline ? await dependencies.loadMemoAccount(account.address) : firstRead;
        if (source.status !== 'active' || source.account.address !== account.address) {
          return { status: 'offer-preflight-failed' };
        }
        let sourceState = source.account;
        if (trustline) {
          const { assetCode: code, assetIssuer: issuer, limit } = trustline;
          if (
            sourceState.balances.some(line => line.kind === 'credit' && line.code === code && line.issuer === issuer)
          ) {
            return { status: 'offer-preflight-failed' };
          }
          // Model only the preceding new trustline for the existing SDEX preflight.
          // The offer itself accounts for the second new reserve entry.
          sourceState = {
            ...sourceState,
            subentryCount: sourceState.subentryCount + 1,
            balances: [
              ...sourceState.balances,
              {
                kind: 'credit',
                code,
                issuer,
                limit,
                balance: '0',
                sellingLiabilities: '0',
                buyingLiabilities: '0',
                isAuthorized: true,
                isAuthorizedToMaintainLiabilities: true,
                isClawbackEnabled: firstRead.account.flags.authClawbackEnabled,
              },
            ],
          };
        }
        // Re-read existing offers after other network preflight reads: they can fill during those lookups.
        if (offer.type !== 'create-offer') {
          if (!offer.offerId || !dependencies.loadOwnedOffer) return { status: 'offer-preflight-failed' };
          reviewedOffer = await dependencies.loadOwnedOffer(account.id, offer.offerId);
          if (
            reviewedOffer.id !== offer.offerId ||
            reviewedOffer.seller !== account.address ||
            assetKey(reviewedOffer.selling) !== assetKey(marketAsset(offer.selling)) ||
            assetKey(reviewedOffer.buying) !== assetKey(marketAsset(offer.buying)) ||
            (input.phase === 'sign' && JSON.stringify(reviewedOffer) !== JSON.stringify(input.reviewedOffer))
          )
            return { status: 'offer-preflight-failed' };
        }
        preflightOffer(
          sourceState,
          {
            type: offer.side,
            selling: marketAsset(offer.selling),
            buying: marketAsset(offer.buying),
            amount: offer.amount,
            price: offer.price,
            offerId: offer.offerId ?? '0',
          },
          ledger,
          reviewedOffer,
          BigInt(intent.fee),
        );
      } catch {
        return { status: 'offer-preflight-failed' };
      }
    }
    if (input.phase === 'inspect') {
      const memoCheck = await checkDappPaymentMemo(intent, dependencies.loadMemoAccount);
      let combinationReview;
      try {
        combinationReview = await inspectCombination();
      } catch {
        return { status: 'invalid' };
      }
      if (!notExpired()) return { status: 'invalid' };
      let biometricReview: object | undefined;
      // Authentication depends on the approved envelope, not which supported operation it contains.
      // Decoding, per-family review and ledger preflight above are still required.
      if (dependencies.sdk.signReviewedWithStrictBiometrics && dependencies.prefersBiometrics?.()) {
        biometricReview = Object.freeze({});
        biometricReviews.set(biometricReview, {
          signerId: signer.id,
          publicKey: signer.publicKey,
          envelopeJson: signer.envelopeJson,
          accountId: account.id,
          transactionXdrBase64: input.transactionXdrBase64,
          networkPassphrase: input.networkPassphrase,
          attempt: createReviewAuthenticationAttempt(),
        });
      }
      return {
        status: 'ready',
        ...(biometricReview ? { biometricReview } : {}),
        intent: {
          ...intent,
          operations,
          ...(memoCheck ? { memoCheck } : {}),
          ...(reviewedOffer ? { reviewedOffer } : {}),
          ...(combinationReview ? { classicCombination: combinationReview } : {}),
        },
      };
    }
    const reviewed = input.biometricReview && biometricReviews.get(input.biometricReview);
    if (
      input.biometricReview &&
      (!reviewed ||
        reviewed.signerId !== signer.id ||
        reviewed.publicKey !== signer.publicKey ||
        reviewed.envelopeJson !== signer.envelopeJson ||
        reviewed.accountId !== account.id ||
        reviewed.networkPassphrase !== input.networkPassphrase ||
        reviewed.transactionXdrBase64 !== input.transactionXdrBase64)
    )
      return { status: 'invalid' };
    const lifetime = classicCombination ? input.classicPreflightLifetime : undefined;
    const wallExpiry = Math.min(expiresAt ?? Infinity, lifetime?.expiresAtUnixMs ?? Infinity);
    const monotonicExpiry = Math.min(
      lifetime?.deadlineMonotonicMs ?? 0,
      performance.now() + (wallExpiry - Date.now()),
    );
    const remainingClassicPreflightMs = () =>
      Math.min(monotonicExpiry - performance.now(), wallExpiry - Date.now());
    const isCurrent = () =>
      current(input.isCurrent) &&
      notExpired() &&
      (!classicCombination ||
        (lifetime !== undefined && !lifetime.signal.aborted && remainingClassicPreflightMs() > 0)) &&
      (!reviewed ||
        dependencies.repository
          .listSignersForAccount(account.id)
          .some(
            item =>
              item.id === reviewed.signerId &&
              item.kind === 'protected-software' &&
              item.publicKey === account.address &&
              item.envelopeJson === reviewed.envelopeJson,
          ));
    if (input.reviewedHash !== intent.hash || !isCurrent()) return { status: 'invalid' };
    if (input.reviewedMemoCheck?.required.length) {
      return { status: 'memo-review-required', memoCheck: input.reviewedMemoCheck };
    }
    const recheck = async (live: () => boolean): Promise<true | DappTransactionSignResult> => {
      const read = async <T,>(load: () => Promise<T>) => {
        if (!live()) throw new Error('request-expired');
        const result = await load();
        if (!live()) throw new Error('request-expired');
        return result;
      };
      const loadAccount: LoadDappMemoAccount = classicCombination
        ? address => read(() => dependencies.loadMemoAccount(address))
        : dependencies.loadMemoAccount;
      const memoCheck = await checkDappPaymentMemo(intent, loadAccount);
      if (!live()) return { status: 'invalid' };
      if (
        memoCheck &&
        (memoCheck.required.length ||
          memoCheck.unchecked.some(address => !input.reviewedMemoCheck?.unchecked.includes(address)))
      ) {
        return { status: 'memo-review-required', memoCheck };
      }
      if (classicCombination) {
        // Read the final combination after Memo without giving each read a fresh lifetime.
        const loadLedger = dependencies.loadLedgerParameters;
        const latest = await preflightDappClassicCombination(
          classicCombination,
          intent,
          loadAccount,
          loadLedger && (() => read(loadLedger)),
          true,
          loadCancellationSnapshot && ((owner, ids, signal) => read(() => loadCancellationSnapshot(owner, ids, signal))),
          lifetime?.signal,
        );
        if (!matchesDappClassicReview(latest, input.reviewedClassicCombination)) {
          return { status: 'invalid' };
        }
      }
      return live() ? true : { status: 'invalid' };
    };

    const checked =
      classicCombination && lifetime
        ? await runDappClassicPreflight(remainingClassicPreflightMs, lifetime.signal, isCurrent, recheck)
        : await recheck(isCurrent);
    if (checked !== true) return checked ?? { status: 'invalid' };
    if (!isCurrent()) return { status: 'invalid' };

    // Consume only at the last boundary: a changed Memo warning needs new review, not a new prompt.
    // The same handle cannot start two system dialogs or silently become a password approval.
    if (reviewed && !(input.appPassphrase ? reviewed.attempt.beginPassword() : reviewed.attempt.beginBiometrics())) {
      return { status: 'invalid' };
    }
    const signed = await signPreparedDappTransaction({
      sdk: dependencies.sdk,
      signer,
      accountAddress: account.address,
      networkPassphrase: input.networkPassphrase,
      appPassphrase: input.appPassphrase,
      strictBiometricAttempt: reviewed ? dependencies.prefersBiometrics : undefined,
      isCurrent,
      review: {
        transactionXdrBase64: input.transactionXdrBase64,
        networkId: input.networkId,
        source: intent.source,
        fee: intent.fee,
        ...(intent.timeBounds?.maxTime === undefined || intent.timeBounds.maxTime === '0'
          ? {}
          : { expiresAtUnixSeconds: Number(intent.timeBounds.maxTime) }),
      },
    }).catch((error: unknown) => {
      if (isCurrent()) reviewed?.attempt.passwordRejected(error);
      throw error;
    });
    if (reviewed && signed.status === 'passphrase-required' && !input.appPassphrase && isCurrent()) {
      reviewed.attempt.offerPassword();
    }
    if (signed.status === 'signed') {
      if (input.biometricReview) biometricReviews.delete(input.biometricReview);
      if (!isCurrent()) return { status: 'invalid' };
      return {
        status: 'signed',
        signedTransaction: signed.signedTransactionXdrBase64,
        signerAddress: account.address,
      };
    }
    return signed;
  };
}

function marketAsset(asset: DappPathAsset): Asset {
  return asset.issuer ? { kind: 'credit', code: asset.code, issuer: asset.issuer } : { kind: 'native' };
}

function current(check: () => boolean): boolean {
  try {
    return check() === true;
  } catch {
    return false;
  }
}
