import { derivePathPaymentProtection } from '@capabilities/path-payment/quotePolicy';
import type { PathPaymentQuote, PathPaymentQuoteClock } from '@capabilities/path-payment/types';
import { amount as fromStroops, stroops } from '@capabilities/stellar/classicAmounts';
import type { StellarPaymentAsset } from '@capabilities/stellar/types';
import { formatDisplayAmount } from '@ui/formatDisplayAmount';

export const swapAssetCode = (asset: StellarPaymentAsset) => (asset.kind === 'native' ? 'XLM' : asset.code);

export function formatSwapFee(value: string): string {
  // Preserve the raw display for an unknown value, rather than presenting a false fee.
  if (!/^\d+$/.test(value)) return value;
  try {
    return `${formatDisplayAmount(fromStroops(BigInt(value)))} XLM`;
  } catch {
    return value;
  }
}

export function swapQuoteRate(source: string, destination: string): string | undefined {
  try {
    const pay = stroops(source);
    if (pay <= 0n) return undefined;
    const display = (stroops(destination) * 10_000_000n) / pay;
    return display > 0n ? formatDisplayAmount(fromStroops(display)) : undefined;
  } catch {
    return undefined;
  }
}

export function swapQuoteProtectionDisplay(quote: PathPaymentQuote, bpsText: string, clock?: PathPaymentQuoteClock) {
  if (!clock || !/^(0|[1-9]\d{0,3})$/.test(bpsText)) return undefined;
  try {
    const protection = derivePathPaymentProtection(quote, Number(bpsText), clock);
    return protection.mode === 'strict_send'
      ? {
          label: 'swap.preview.minReceive',
          value: `${formatDisplayAmount(protection.destinationMinimum)} ${swapAssetCode(quote.request.destinationAsset)}`,
        }
      : {
          label: 'swap.preview.maxSend',
          value: `${formatDisplayAmount(protection.sourceMaximum)} ${swapAssetCode(quote.request.sourceAsset)}`,
        };
  } catch {
    return undefined;
  }
}
