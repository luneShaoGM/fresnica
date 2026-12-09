import { stripAmountPadding } from '@ui/formatDisplayAmount';
import type {
  DappOperationIntent,
  DappPathAsset,
} from '../../../../capabilities/dapp-interaction/dappTransactionIntent';

export function assetName(asset: DappPathAsset): string {
  return asset.issuer ? `${asset.code} · ${asset.issuer}` : asset.code;
}

export function dappOperationDetails(op: DappOperationIntent):
  | {
      title: string;
      warning?: string;
      rows: readonly (readonly [label: string, value: string])[];
    }
  | undefined {
  if (op.type === 'bump-sequence') {
    return {
      title: 'dapps.sign.bumpSequence',
      warning: 'dapps.sign.bumpSequenceWarning',
      rows: [['dapps.sign.sequence', op.nextSequence]],
    };
  }
  if (op.type === 'manage-data') {
    return {
      title: op.valueHex === null ? 'dapps.sign.removeAccountData' : 'dapps.sign.writeAccountData',
      rows: [
        ['dapps.sign.dataKey', op.name],
        ...(op.valueHex === null
          ? []
          : [[op.valueHex.length === 0 ? 'dapps.sign.emptyBytes' : 'dapps.sign.dataBytes', op.valueHex] as const]),
      ],
    };
  }
  if (op.type === 'claim-balance' && op.credit) {
    return {
      title: 'dapps.sign.claimBalance',
      rows: [
        ['dapps.sign.balanceId', op.balanceId],
        ['dapps.sign.amount', `${stripAmountPadding(op.credit.amount)} ${assetName(op.credit.asset)}`],
      ],
    };
  }
  if (op.type === 'create-claimable-balance' && op.reserveXlm) {
    return {
      title: 'dapps.sign.createClaimableBalance',
      warning: op.refundWindow ? 'dapps.sign.refundWindowWarning' : 'dapps.sign.claimableWarning',
      rows: [
        ['dapps.sign.amount', `${stripAmountPadding(op.amount)} ${assetName(op.asset)}`],
        ['dapps.sign.claimableReserve', `${stripAmountPadding(op.reserveXlm)} XLM`],
        ['dapps.sign.claimableReserveRelease', ''],
        ...(op.refundWindow
          ? [
              ['dapps.sign.claimCutoffUtc', op.refundWindow.cutoffUtc] as const,
              ['dapps.sign.claimBeforeCutoff', op.refundWindow.recipient] as const,
              ['dapps.sign.reclaimFromCutoff', op.refundWindow.refundAccount] as const,
            ]
          : op.claimants.map(claimant => ['dapps.sign.claimant', claimant] as const)),
      ],
    };
  }
  if ('poolId' in op && op.assets) {
    const [a, b] = op.assets.map(assetName);
    const pool: readonly (readonly [string, string])[] = [
      ['dapps.sign.poolId', op.poolId],
      ['dapps.sign.poolAssetA', a],
      ['dapps.sign.poolAssetB', b],
    ];
    if (op.type === 'pool-deposit')
      return {
        title: 'dapps.sign.poolDeposit',
        warning: 'dapps.sign.poolDepositWarning',
        rows: [
          ...pool,
          ['dapps.sign.maximumSend', `${stripAmountPadding(op.maxA)} ${a}`],
          ['dapps.sign.maximumSend', `${stripAmountPadding(op.maxB)} ${b}`],
          ['dapps.sign.poolPriceBounds', `${op.minPrice} – ${op.maxPrice} (${a} / ${b})`],
        ],
      };
    if (op.type === 'pool-withdraw')
      return {
        title: 'dapps.sign.poolWithdraw',
        warning: op.minA === '0.0000000' || op.minB === '0.0000000' ? 'dapps.sign.poolZeroMinimum' : undefined,
        rows: [
          ...pool,
          ['dapps.sign.poolShares', stripAmountPadding(op.shares)],
          ['dapps.sign.minimumReceive', `${stripAmountPadding(op.minA)} ${a}`],
          ['dapps.sign.minimumReceive', `${stripAmountPadding(op.minB)} ${b}`],
        ],
      };
    return {
      title: op.removing ? 'dapps.sign.poolRemoveTrustline' : 'dapps.sign.poolTrustline',
      warning: op.removing ? undefined : 'dapps.sign.trustlineReserve',
      rows: [...pool, ['dapps.sign.trustlineLimit', stripAmountPadding(op.limit)]],
    };
  }
  if ('contract' in op && op.type !== 'soroban-transfer' && op.type !== 'soroban-supply-collateral') {
    const title = {
      'soroban-supply': 'dapps.sign.blendSupply',
      'soroban-withdraw': 'dapps.sign.blendWithdraw',
      'soroban-withdraw-collateral': 'dapps.sign.blendWithdrawCollateral',
      'soroban-borrow': 'dapps.sign.blendBorrow',
      'soroban-repay': 'dapps.sign.blendRepay',
    }[op.type];
    const cap = op.type === 'soroban-withdraw' || op.type === 'soroban-withdraw-collateral';
    return {
      title,
      warning:
        op.type === 'soroban-borrow'
          ? 'dapps.sign.blendBorrowWarning'
          : op.type === 'soroban-withdraw-collateral'
            ? 'dapps.sign.blendCollateralWarning'
            : undefined,
      rows: [
        ['dapps.sign.contract', op.contract],
        ['dapps.sign.destination', op.destination],
        [cap ? 'dapps.sign.maximumAmount' : 'dapps.sign.amount', `${stripAmountPadding(op.amount)} ${op.assetCode}`],
      ],
    };
  }
  return undefined;
}
