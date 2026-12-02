import { Asset, LiquidityPoolAsset, LiquidityPoolFeeV18, getLiquidityPoolId } from '@stellar/stellar-sdk';
import type { Operation, xdr } from '@stellar/stellar-sdk';

import type { DappPathAsset, DappPoolIntent } from '../../capabilities/dapp-interaction/dappTransactionIntent';
import type { StellarLiquidityPoolState } from '../../capabilities/stellar/types';

export function liquidityPoolId(line: LiquidityPoolAsset): string {
  return Array.from(getLiquidityPoolId('constant_product', line.getLiquidityPoolParameters()), byte =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export function readDappPoolAssets(
  state: StellarLiquidityPoolState,
  expectedId: string,
): readonly [DappPathAsset, DappPathAsset] | undefined {
  if (state.id !== expectedId || state.reserveAssets.length !== 2) return undefined;
  try {
    const parse = (value: string) => {
      if (value === 'native') return Asset.native();
      const [code, issuer, rest] = value.split(':');
      if (rest !== undefined || !issuer) throw new Error('Invalid pool reserve');
      return new Asset(code, issuer);
    };
    const a = parse(state.reserveAssets[0]);
    const b = parse(state.reserveAssets[1]);
    // Verify the asset pair and ordering rather than trusting the remote label or ID.
    if (liquidityPoolId(new LiquidityPoolAsset(a, b, LiquidityPoolFeeV18)) !== expectedId) return undefined;
    const describe = (asset: Asset) =>
      Object.freeze({ code: asset.getCode(), ...(asset.isNative() ? {} : { issuer: asset.getIssuer() }) });
    return Object.freeze([describe(a), describe(b)] as const);
  } catch {
    return undefined;
  }
}

export function readPoolTrade(
  op: Operation.LiquidityPoolDeposit | Operation.LiquidityPoolWithdraw,
  body: xdr.OperationBody,
): DappPoolIntent | undefined {
  const poolId = op.liquidityPoolId;
  if (!/^[0-9a-f]{64}$/.test(poolId)) return undefined;
  const nonnegative = (amount: string) => /^\d+\.\d{7}$/.test(amount);
  const positive = (amount: string) => nonnegative(amount) && amount !== '0.0000000';
  if (op.type === 'liquidityPoolDeposit' && body.type === 'liquidityPoolDeposit') {
    const { minPrice, maxPrice } = body.liquidityPoolDepositOp;
    if (
      !positive(op.maxAmountA) ||
      !positive(op.maxAmountB) ||
      minPrice.n <= 0 ||
      minPrice.d <= 0 ||
      maxPrice.n <= 0 ||
      maxPrice.d <= 0 ||
      BigInt(minPrice.n) * BigInt(maxPrice.d) > BigInt(maxPrice.n) * BigInt(minPrice.d)
    )
      return undefined;
    return Object.freeze({
      type: 'pool-deposit',
      poolId,
      maxA: op.maxAmountA,
      maxB: op.maxAmountB,
      minPrice: `${minPrice.n}/${minPrice.d}`,
      maxPrice: `${maxPrice.n}/${maxPrice.d}`,
    });
  }
  if (
    op.type === 'liquidityPoolWithdraw' &&
    positive(op.amount) &&
    nonnegative(op.minAmountA) &&
    nonnegative(op.minAmountB)
  ) {
    return Object.freeze({
      type: 'pool-withdraw',
      poolId,
      shares: op.amount,
      minA: op.minAmountA,
      minB: op.minAmountB,
    });
  }
  return undefined;
}
