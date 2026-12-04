import {
  checkDappPaymentMemo,
  type LoadDappMemoAccount,
} from '../../capabilities/dapp-interaction/checkDappPaymentMemo';
import { feeBumpDebitBoundsPass } from '../../capabilities/dapp-interaction/dappFeeBumpReview';
import { dappTransactionReviewExpiryMs } from '../../capabilities/dapp-interaction/dappTransactionIntent';
import type { DappClassicPreflightLifetime } from '../../capabilities/dapp-interaction/dappTransactionSigner';
import { runDappClassicPreflight } from '../../capabilities/dapp-interaction/runDappClassicPreflight';
import type { StellarLedgerParameters } from '../../capabilities/stellar/types';
import { readReviewableDappFeeBump } from '../../platform/stellar/readReviewableDappFeeBump';

// Internal integration probe only: no SDK, native presentation, reply, signing or submission.
// A future attested flow can run this at inspection and again before signing the original bytes.
export async function inspectCandidateDappFeeBump(input: {
  originalXdr: string;
  networkPassphrase: string;
  selectedPayer: string;
  lifetime: DappClassicPreflightLifetime;
  isCurrent: () => boolean;
  loadAccount: LoadDappMemoAccount;
  loadLedger: () => Promise<StellarLedgerParameters>;
}) {
  const review = readReviewableDappFeeBump(input.originalXdr, input.networkPassphrase, input.selectedPayer);
  if (!review) return undefined;
  const expiresAt = Math.min(
    dappTransactionReviewExpiryMs(review.inner) ?? 0,
    input.lifetime.expiresAtUnixMs ?? Infinity,
  );
  const cappedMonotonic = Math.min(input.lifetime.deadlineMonotonicMs, performance.now() + (expiresAt - Date.now()));
  return runDappClassicPreflight(
    () => Math.min(cappedMonotonic - performance.now(), expiresAt - Date.now()),
    input.lifetime.signal,
    input.isCurrent,
    async live => {
      const load: LoadDappMemoAccount = async addr => {
        if (!live()) throw new Error('request-expired');
        const response = await input.loadAccount(addr);
        if (!live()) throw new Error('request-expired');
        return response;
      };
      const memoCheck = await checkDappPaymentMemo(review.inner, load);
      if (!live()) return undefined;
      if (memoCheck?.required.length) return { status: 'memo-required' as const, memoCheck };
      const ledger = await input.loadLedger();
      if (!live()) return undefined;
      const inner = review.feePayer === review.inner.source ? undefined : await load(review.inner.source);
      const payer = await load(review.feePayer);
      if (payer.status !== 'active' || (inner && inner.status !== 'active')) return undefined;
      if (!feeBumpDebitBoundsPass(review, payer.account, inner?.account ?? payer.account, ledger)) return undefined;
      return { status: 'candidate-review' as const, review, memoCheck };
    },
  );
}
