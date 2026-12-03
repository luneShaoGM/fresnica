import type { AccountRecord } from '../capabilities/account/types';
import type { PreparePaymentDependencies } from '../capabilities/payment/preparePayment';
import {
  resolveRequestPayers,
  type RequestPayerBlockedReason,
  type RequestPayerSelection,
} from '../capabilities/request/requestPayers';
import type { RequestPaymentIntent, RequestParseResult } from '../capabilities/request/requestUri';
import { parseRequestInput } from '../capabilities/request/requestUri';
import type { RequestProductDependencies } from '../features/request/requestProductFlow';

export type RequestDeepLinkParsed = Readonly<{
  kind: 'parsed';
  result: RequestParseResult;
  diagnostics: Readonly<{
    carrier: 'deep-link';
    outcome: RequestParseResult['diagnostics']['outcome'];
    category: RequestParseResult['diagnostics']['category'];
  }>;
}>;

export type RequestDeepLinkResolved =
  | Readonly<{ intent: RequestPaymentIntent }> & Extract<RequestPayerSelection, { kind: 'ready' }>
  | Readonly<{
      kind: 'blocked';
      reason: 'invalid' | 'unsupported' | 'network-mismatch' | RequestPayerBlockedReason;
    }>;

export function parseRequestDeepLink(
  dependencies: Pick<RequestProductDependencies, 'gateway' | 'network'>,
  rawUrl: string,
): RequestDeepLinkParsed {
  const result = parseRequestInput(
    {
      currentNetwork: dependencies.network,
      isClassicAccountAddress: address => dependencies.gateway.isClassicAccountAddress(address),
    },
    rawUrl,
  );

  return Object.freeze({
    kind: 'parsed',
    result,
    diagnostics: Object.freeze({
      carrier: 'deep-link',
      outcome: result.diagnostics.outcome,
      category: result.diagnostics.category,
    }),
  });
}

export async function resolveRequestDeepLink(
  dependencies: Pick<PreparePaymentDependencies, 'gateway' | 'network'>,
  parsed: RequestDeepLinkParsed,
  accounts: readonly AccountRecord[],
  canSign: (accountId: string) => boolean,
  isCurrent?: () => boolean,
): Promise<RequestDeepLinkResolved | undefined> {
  if (parsed.result.status === 'unsupported') {
    return { kind: 'blocked', reason: 'unsupported' };
  }
  if (parsed.result.status === 'rejected') {
    return {
      kind: 'blocked',
      reason: parsed.result.reason === 'network-mismatch' ? 'network-mismatch' : 'invalid',
    };
  }

  const intent = parsed.result.intent;
  const selection = await resolveRequestPayers(dependencies, intent, accounts, canSign, isCurrent);
  return selection?.kind === 'ready' ? { ...selection, intent } : selection;
}
