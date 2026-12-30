import type { StellarPaymentMemo } from '@capabilities/stellar/types';
import { isPathSwap } from '@capabilities/history/pathPaymentHistory';
import type { HistoryAsset, HistoryEntry } from '@capabilities/history/types';
import { formatPublicAddress, formatPublicIdentifier } from '@ui/formatPublicAddress';
import { activityEntryPresentation, offerStatusText, type ActivityTone } from './activityList';

type Translate = (key: string, params?: Readonly<Record<string, string | number>>) => string;
type FormatNumber = (value: string | number, precision?: number) => string;
export type ActivityIdentityNames = ReadonlyMap<string, string> &
  Readonly<{
    contractName?: (identity: string) => string | undefined;
    addressLabel?: (address: string) => string;
    resolve?: (address: string, memo?: StellarPaymentMemo) => string | undefined;
  }>;
function nameFor(entry: HistoryEntry, address: string, names?: ActivityIdentityNames): string | undefined {
  const memo = entry.recipientMemo?.recipient === address ? entry.recipientMemo.memo : undefined;
  return names?.resolve ? names.resolve(address, memo)?.trim() : names?.get(address)?.trim();
}
function addressLabel(address: string, names?: ActivityIdentityNames) {
  return names?.addressLabel?.(address) ?? formatPublicAddress(address);
}

// Vary only colliding address previews, keeping ordinary rows compact.
export function activityAddressLabels(addresses: readonly string[]): ReadonlyMap<string, string> {
  const unique = [...new Set(addresses)];
  const groups = new Map<string, string[]>();
  for (const address of unique) {
    const label = formatPublicAddress(address);
    const group = groups.get(label) ?? [];
    group.push(address);
    groups.set(label, group);
  }
  const labels = new Map<string, string>();
  for (const group of groups.values()) {
    let edge = 4;
    const maxEdge = Math.max(...group.map(address => Math.ceil(address.length / 2)));
    while (edge < maxEdge && new Set(group.map(address => formatPublicIdentifier(address, edge))).size < group.length) edge += 1;
    for (const address of group) labels.set(address, formatPublicIdentifier(address, edge));
  }
  return labels;
}

export type ActivityRowPresentation = Readonly<{
  title: string;
  operation: string;
  subject:
    | Readonly<{ kind: 'account'; address: string }>
    | Readonly<{ kind: 'asset'; asset: HistoryAsset }>
    | Readonly<{ kind: 'asset-pair'; source: HistoryAsset; destination: HistoryAsset }>
    | Readonly<{ kind: 'contract'; identity: string }>
    | Readonly<{ kind: 'reference'; identity: string }>
    | Readonly<{ kind: 'unsupported' }>;
  money?: Readonly<{ amount: string; asset: HistoryAsset; tone: ActivityTone }>;
  reserveMoney?: readonly Readonly<{ amount: string; asset: HistoryAsset; tone: ActivityTone }>[];
}>;

// List presentation is deliberately separate from the exact operation detail summary.
export function activityRowPresentation(
  entry: HistoryEntry,
  t: Translate,
  formatNumber: FormatNumber,
  names?: ActivityIdentityNames,
): ActivityRowPresentation {
  const detail = activityEntryPresentation(entry, t, formatNumber);
  const money = (raw: string, asset: HistoryAsset, direction: ActivityTone) => {
    const tone = /^0+(?:\.0+)?$/.test(raw) ? 'neutral' : direction;
    const sign = tone === 'positive' ? '+' : tone === 'negative' ? '−' : '';
    return { amount: sign + formatNumber(raw, 7), asset, tone };
  };
  switch (entry.kind) {
    case 'trust-authorization':
    case 'trust-flags':
      return { title: entry.asset.code, operation: detail.title, subject: { kind: 'asset', asset: entry.asset } };
    case 'sponsorship': {
      const peer = entry.role === 'sponsor' ? entry.beneficiary : entry.sponsor;
      return {
        title: nameFor(entry, peer, names) || addressLabel(peer, names),
        operation: detail.title,
        subject: { kind: 'account', address: peer },
      };
    }
    case 'failed': {
      const failed = entry.subject;
      const operation = `${detail.title} · ${entry.operationType}`;
      if (failed?.kind === 'asset') return { title: failed.asset.code, operation, subject: failed };
      if (failed?.kind === 'asset-pair')
        return { title: `${failed.source.code} / ${failed.destination.code}`, operation, subject: failed };
      if (failed?.kind === 'contract')
        return {
          title: failed.identity
            ? names?.contractName?.(failed.identity) || formatPublicAddress(failed.identity)
            : entry.operationType.replace(/_/g, ' '),
          operation,
          subject: { kind: 'contract', identity: failed.identity ?? entry.id },
        };
      const peer = failed?.kind === 'account' ? failed.address : entry.sourceAccount;
      return {
        title: nameFor(entry, peer, names) || addressLabel(peer, names),
        operation,
        subject: { kind: 'account', address: peer },
      };
    }
    case 'account-control':
      return {
        title:
          nameFor(entry, entry.counterparty ?? entry.sourceAccount, names) ||
          addressLabel(entry.counterparty ?? entry.sourceAccount, names),
        operation: detail.title,
        subject: { kind: 'account', address: entry.counterparty ?? entry.sourceAccount },
      };
    case 'maintenance':
      return {
        title:
          entry.operationType === 'extend_footprint_ttl' || entry.operationType === 'restore_footprint'
            ? detail.title
            : nameFor(entry, entry.sourceAccount, names) || addressLabel(entry.sourceAccount, names),
        operation: detail.title,
        subject:
          entry.operationType === 'extend_footprint_ttl' || entry.operationType === 'restore_footprint'
            ? { kind: 'contract', identity: entry.sourceAccount }
            : { kind: 'account', address: entry.sourceAccount },
      };
    case 'contract': {
      const identity = entry.contractId ?? entry.deployer;
      return {
        title:
          entry.hostFunction === 'invoke' && entry.contractId
            ? names?.contractName?.(entry.contractId) || formatPublicAddress(entry.contractId)
            : detail.title,
        operation: [detail.title, entry.functionName].filter(Boolean).join(' · '),
        subject: { kind: 'contract', identity: identity ?? entry.id },
        reserveMoney: (entry.events ?? [])
          .filter(event => event.direction !== 'neutral')
          .slice(0, 2)
          .map(event => money(event.amount, event.asset,
            event.direction === 'incoming' ? 'positive' : event.direction === 'outgoing' ? 'negative' : 'neutral')),
      };
    }
    case 'claimable-reference':
      if (entry.asset && entry.amount !== undefined) {
        const claimed = entry.operationType === 'claim_claimable_balance';
        return {
          title: entry.asset.code,
          operation: detail.title,
          subject: { kind: 'asset', asset: entry.asset },
          money: money(entry.amount, entry.asset, claimed ? 'positive' : 'neutral'),
        };
      }
      return {
        title: formatPublicIdentifier(entry.balanceId),
        operation: detail.title,
        subject: { kind: 'account', address: entry.sourceAccount },
      };
    case 'claimable-create':
    case 'clawback': {
      const monetary = entry.kind === 'claimable-create' ? entry.role === 'funder' : entry.role === 'holder';
      return {
        title: entry.asset.code,
        operation: detail.title,
        subject: { kind: 'asset', asset: entry.asset },
        ...(monetary ? { money: money(entry.amount, entry.asset, detail.tone) } : {}),
      };
    }
    case 'offer':
      return {
        title: `${entry.sellingAsset.code} / ${entry.buyingAsset.code}`,
        operation: offerStatusText(entry, t),
        subject: { kind: 'asset-pair', source: entry.sellingAsset, destination: entry.buyingAsset },
        ...(!entry.cancellation && entry.order?.sold && entry.order.received ? { reserveMoney: [
          money(entry.order.sold, entry.sellingAsset, 'negative'),
          money(entry.order.received, entry.buyingAsset, 'positive'),
        ] } : {}),
      };
    case 'liquidity-pool': {
      const deposit = entry.operationType === 'liquidity_pool_deposit';
      return {
        title: entry.reserves.map(leg => leg.asset.code).join(' / '),
        operation: detail.title,
        subject: { kind: 'asset-pair', source: entry.reserves[0].asset, destination: entry.reserves[1].asset },
        reserveMoney: entry.reserves.map(leg => money(leg.amount, leg.asset, deposit ? 'negative' : 'positive')),
      };
    }
    case 'path-payment': {
      const swap = isPathSwap(entry);
      const pair = `${entry.sourceAsset.code} → ${entry.destinationAsset.code}`;
      const outgoing = entry.direction === 'outgoing';
      return {
        title: swap
          ? `${entry.sourceAsset.code} / ${entry.destinationAsset.code}`
          : nameFor(entry, entry.counterparty, names) || addressLabel(entry.counterparty, names),
        operation: `${detail.title} · ${pair}`,
        subject: swap
          ? { kind: 'asset-pair', source: entry.sourceAsset, destination: entry.destinationAsset }
          : { kind: 'account', address: entry.counterparty },
        money: money(outgoing ? entry.sourceAmount : entry.destinationAmount,
          outgoing ? entry.sourceAsset : entry.destinationAsset, detail.tone),
      };
    }
    case 'payment':
    case 'create-account': {
      const asset: HistoryAsset = entry.kind === 'payment' ? entry.asset : { kind: 'native', code: 'XLM' };
      const rawAmount = entry.kind === 'payment' ? entry.amount : entry.startingBalance;
      return {
        title: nameFor(entry, entry.counterparty, names) || addressLabel(entry.counterparty, names),
        operation: entry.kind === 'create-account' ? t('activity.entry.createAccount') : detail.title,
        subject: { kind: 'account', address: entry.counterparty },
        money: money(rawAmount, asset, detail.tone),
      };
    }
    case 'change-trust':
      return {
        title: entry.asset.code,
        operation: t(
          /^0+(?:\.0+)?$/.test(entry.limit) ? 'activity.entry.trustlineRemoved' : 'activity.entry.trustlineChanged',
        ),
        subject: { kind: 'asset', asset: entry.asset },
      };
    case 'unsupported':
      return { title: detail.title, operation: t('activity.entry.unsupported'), subject: { kind: 'unsupported' } };
  }
}

export function activityAssetIdentity(asset: HistoryAsset): string {
  return asset.kind === 'native' ? 'native:XLM' : JSON.stringify([asset.code, asset.issuer]);
}
