import {
  checkDappPaymentMemo,
  type LoadDappMemoAccount,
} from '../../capabilities/dapp-interaction/checkDappPaymentMemo';
import type { AccountSignerRepository } from '../../capabilities/account/AccountSignerRepository';
import type { DappTransactionSigner } from '../../capabilities/dapp-interaction/dappTransactionSigner';
import { signPreparedDappTransaction } from '../../capabilities/dapp-interaction/signPreparedDappTransaction';
import {
  dappTransactionReviewExpiryMs,
  type DappPathAsset,
} from '../../capabilities/dapp-interaction/dappTransactionIntent';
import type { StellarLedgerParameters } from '../../capabilities/stellar/types';
import type { Asset } from '../../capabilities/markets/types';
import { preflightOffer } from '../../capabilities/sdex/offerPolicy';
import { NETWORKS } from '../../capabilities/network/networkPreferences';
import type { FresnicaSdkPort } from '../../capabilities/ports/FresnicaSdkPort';
import { readReviewableDappTransaction } from '../../platform/stellar/readReviewableDappTransaction';

export function createDappTransactionSigner(dependencies: {
  sdk: FresnicaSdkPort;
  loadMemoAccount: LoadDappMemoAccount;
  loadLedgerParameters?: () => Promise<StellarLedgerParameters>;
  repository: AccountSignerRepository;
}): DappTransactionSigner {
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
    if (!signer) return { status: 'unsupported-signer' };

    const intent = readReviewableDappTransaction(input.transactionXdrBase64, input.networkPassphrase, account.address);
    if (!intent) return { status: 'invalid' };
    const expiresAt = dappTransactionReviewExpiryMs(intent);
    const notExpired = () => expiresAt === undefined || Date.now() < expiresAt;
    if (!notExpired()) return { status: 'invalid' };
    const offer = intent.operations.find(operation => operation.type === 'create-offer');
    if (offer) {
      if (input.phase === 'sign' && (input.reviewedHash !== intent.hash || !current(input.isCurrent))) {
        return { status: 'invalid' };
      }
      try {
        if (!dependencies.loadLedgerParameters) return { status: 'offer-preflight-failed' };
        const [state, ledger] = await Promise.all([
          dependencies.loadMemoAccount(account.address),
          dependencies.loadLedgerParameters(),
        ]);
        if (state.status !== 'active' || state.account.address !== account.address) {
          return { status: 'offer-preflight-failed' };
        }
        let sourceState = state.account;
        const trustline = intent.operations.find(operation => operation.type === 'change-trust');
        if (trustline) {
          const { assetCode: code, assetIssuer: issuer, limit } = trustline;
          if (
            offer.buying.code !== code ||
            offer.buying.issuer !== issuer ||
            issuer === account.address ||
            sourceState.balances.some(line => line.kind === 'credit' && line.code === code && line.issuer === issuer)
          )
            return { status: 'offer-preflight-failed' };
          const issuerState = await dependencies.loadMemoAccount(issuer);
          if (
            issuerState.status !== 'active' ||
            issuerState.account.address !== issuer ||
            issuerState.account.flags.authRequired
          )
            return { status: 'offer-preflight-failed' };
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
                isClawbackEnabled: issuerState.account.flags.authClawbackEnabled,
              },
            ],
          };
        }
        preflightOffer(
          sourceState,
          {
            type: offer.side,
            selling: marketAsset(offer.selling),
            buying: marketAsset(offer.buying),
            amount: offer.amount,
            price: offer.price,
            offerId: '0',
          },
          ledger,
          undefined,
          BigInt(intent.fee),
        );
      } catch {
        return { status: 'offer-preflight-failed' };
      }
    }
    if (input.phase === 'inspect') {
      const memoCheck = await checkDappPaymentMemo(intent, dependencies.loadMemoAccount);
      if (!notExpired()) return { status: 'invalid' };
      return { status: 'ready', intent: memoCheck ? { ...intent, memoCheck } : intent };
    }
    const isCurrent = () => current(input.isCurrent) && notExpired();
    if (input.reviewedHash !== intent.hash || !isCurrent()) return { status: 'invalid' };
    if (input.reviewedMemoCheck?.required.length) {
      return { status: 'memo-review-required', memoCheck: input.reviewedMemoCheck };
    }
    const memoCheck = await checkDappPaymentMemo(intent, dependencies.loadMemoAccount);
    if (!isCurrent()) return { status: 'invalid' };
    if (
      memoCheck &&
      (memoCheck.required.length ||
        memoCheck.unchecked.some(address => !input.reviewedMemoCheck?.unchecked.includes(address)))
    ) {
      return { status: 'memo-review-required', memoCheck };
    }

    const signed = await signPreparedDappTransaction({
      sdk: dependencies.sdk,
      signer,
      accountAddress: account.address,
      networkPassphrase: input.networkPassphrase,
      appPassphrase: input.appPassphrase,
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
    });
    if (signed.status === 'signed') {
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
