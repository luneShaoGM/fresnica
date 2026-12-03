import type { AccountSignerRepository } from '../account/AccountSignerRepository';
import { orderAccounts } from '../account/accountOrder';
import type { AccountRecord } from '../account/types';
import {
  assertPaymentSourceCanSendAsset,
  PaymentSourceIneligibleError,
  type PreparePaymentDependencies,
} from '../payment/preparePayment';
import type { RequestPaymentIntent } from './requestUri';

export type RequestPayer = Readonly<Pick<AccountRecord, 'id' | 'address' | 'label'>>;
export type RequestPayerBlockedReason = 'no-account' | 'account-ineligible' | 'lookup-failed';
export type RequestPayerSelection =
  | Readonly<{ kind: 'ready'; payers: readonly RequestPayer[]; incomplete: boolean }>
  | Readonly<{ kind: 'blocked'; reason: RequestPayerBlockedReason }>;

type Dependencies = Pick<PreparePaymentDependencies, 'network' | 'gateway'>;
type PayerRequirements = Pick<RequestPaymentIntent, 'networkId' | 'networkPassphrase' | 'asset' | 'amount'>;
type AccountLookup = Pick<AccountSignerRepository, 'getAccount' | 'listSignersForAccount'>;

export function isRequestPayerSupported(repository: Pick<AccountLookup, 'listSignersForAccount'>, id: string) {
  const signers = repository.listSignersForAccount(id);
  return signers.length === 1 && signers[0].kind === 'protected-software' && !!signers[0].envelopeJson;
}

function isCandidate(deps: Dependencies, intent: PayerRequirements, account: AccountRecord) {
  return !account.hidden &&
    account.identityKind === 'classic' &&
    account.networkId === deps.network.id &&
    intent.networkId === deps.network.id &&
    intent.networkPassphrase === deps.network.networkPassphrase;
}

async function checkPayer(
  deps: Dependencies,
  intent: PayerRequirements,
  account: AccountRecord,
  canSign: (id: string) => boolean,
): Promise<'eligible' | 'ineligible' | 'lookup-failed'> {
  if (!isCandidate(deps, intent, account)) return 'ineligible';
  // Send cannot prefill an issuer's self-issued balance, which has no trustline row.
  if (intent.asset.kind === 'credit' && intent.asset.issuer === account.address) return 'ineligible';
  try {
    if (!canSign(account.id)) return 'ineligible';
    await assertPaymentSourceCanSendAsset(deps, account, { asset: intent.asset, amount: intent.amount });
    return 'eligible';
  } catch (error) {
    return error instanceof PaymentSourceIneligibleError ? 'ineligible' : 'lookup-failed';
  }
}

export async function resolveRequestPayers(
  deps: Dependencies,
  intent: PayerRequirements,
  accounts: readonly AccountRecord[],
  canSign: (id: string) => boolean,
  isCurrent: () => boolean = () => true,
): Promise<RequestPayerSelection | undefined> {
  const candidates = orderAccounts(accounts.filter(account => isCandidate(deps, intent, account)));
  if (!candidates.length) return { kind: 'blocked', reason: 'no-account' };

  const payers: RequestPayer[] = [];
  let incomplete = false;
  // Sequential reads limit node load and let an abandoned request stop before the next account.
  for (const account of candidates) {
    if (!isCurrent()) return undefined;
    const eligibility = await checkPayer(deps, intent, account, canSign);
    if (!isCurrent()) return undefined;
    if (eligibility === 'eligible') {
      payers.push({ id: account.id, address: account.address, label: account.label });
    } else if (eligibility === 'lookup-failed') {
      incomplete = true;
    }
  }

  if (payers.length) return { kind: 'ready', payers, incomplete };
  return { kind: 'blocked', reason: incomplete ? 'lookup-failed' : 'account-ineligible' };
}

export async function recheckRequestPayer(
  deps: Dependencies & { repository: AccountLookup },
  intent: PayerRequirements,
  selection: RequestPayer,
  isCurrent: () => boolean,
): Promise<
  Readonly<{ kind: 'ready'; account: AccountRecord }> |
  Readonly<{ kind: 'blocked'; reason: Exclude<RequestPayerBlockedReason, 'no-account'> }> |
  undefined
> {
  function readCandidate() {
    const candidate = deps.repository.getAccount(selection.id);
    return candidate?.address === selection.address && isCandidate(deps, intent, candidate) ? candidate : undefined;
  }

  if (!isCurrent()) return undefined;
  try {
    const account = readCandidate();
    if (!account) return { kind: 'blocked', reason: 'account-ineligible' };
    const canSign = (id: string) => isRequestPayerSupported(deps.repository, id);
    const outcome = await checkPayer(deps, intent, account, canSign);
    if (!isCurrent()) return undefined;
    if (outcome === 'lookup-failed') return { kind: 'blocked', reason: outcome };
    const latest = readCandidate();
    return outcome === 'eligible' && latest && canSign(latest.id)
      ? { kind: 'ready', account: latest }
      : { kind: 'blocked', reason: 'account-ineligible' };
  } catch {
    return isCurrent() ? { kind: 'blocked', reason: 'lookup-failed' } : undefined;
  }
}
