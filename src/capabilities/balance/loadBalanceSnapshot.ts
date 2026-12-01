import type { AccountRecord } from '../account/types';
import type { BalanceGatewayPort } from './BalanceGateway';
import type { StellarAccountBalanceResult } from '../stellar/types';
import type { BalanceLine, BalanceSnapshot } from './types';

export type BalanceDependencies = Readonly<{
  gateway: BalanceGatewayPort;
  networkId: string;
}>;

export async function loadBalanceSnapshot(
  dependencies: BalanceDependencies,
  account: AccountRecord,
): Promise<BalanceSnapshot> {
  if (account.networkId !== dependencies.networkId) {
    throw new Error(`balance-network-mismatch:${account.networkId}`);
  }

  if (account.identityKind !== 'classic') {
    return { status: 'unsupported-account', address: account.address };
  }

  const result = await dependencies.gateway.loadAccountBalances(account.address);
  if (result.status === 'inactive') {
    return result;
  }

  return projectActiveBalanceSnapshot(result);
}

export function projectActiveBalanceSnapshot(
  result: Extract<StellarAccountBalanceResult, { status: 'active' }>,
): Extract<BalanceSnapshot, { status: 'active' }> {
  const balances: BalanceLine[] = [];
  let hiddenLiquidityPoolShareCount = 0;

  for (const line of result.balances) {
    switch (line.kind) {
      case 'native':
        balances.push({
          asset: { kind: 'native', code: 'XLM' },
          balance: line.balance,
        });
        break;
      case 'credit':
        balances.push({
          asset: { kind: 'credit', code: line.code, issuer: line.issuer },
          balance: line.balance,
          ...(line.limit === undefined ? {} : { limit: line.limit }),
          ...(line.buyingLiabilities === undefined ? {} : { buyingLiabilities: line.buyingLiabilities }),
          ...(line.sellingLiabilities === undefined ? {} : { sellingLiabilities: line.sellingLiabilities }),
          ...(line.isAuthorized === undefined ? {} : { isAuthorized: line.isAuthorized }),
          ...(line.isAuthorizedToMaintainLiabilities === undefined
            ? {}
            : { isAuthorizedToMaintainLiabilities: line.isAuthorizedToMaintainLiabilities }),
          ...(line.isClawbackEnabled === undefined ? {} : { isClawbackEnabled: line.isClawbackEnabled }),
        });
        break;
      case 'liquidity-pool-share':
        hiddenLiquidityPoolShareCount += 1;
        break;
    }
  }

  return {
    status: 'active',
    address: result.address,
    balances,
    hiddenLiquidityPoolShareCount,
  };
}
