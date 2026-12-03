import { amount, MAX_STROOPS } from '../stellar/classicAmounts';

export const XLM_QUOTE_TTL_MS = 300_000;

export type FiatCurrency = 'USD' | 'EUR' | 'CNY';
export type XlmQuote = Readonly<{ currency: FiatCurrency; rate: string; updatedAt: number; source: 'CoinGecko' }>;
export interface XlmQuotePort {
  load(currency: FiatCurrency, signal: AbortSignal): Promise<XlmQuote>;
}
export function parseXlmQuote(raw: unknown, currency: FiatCurrency, now: number): XlmQuote {
  const stellar = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).stellar : undefined;
  const fields = stellar && typeof stellar === 'object' ? (stellar as Record<string, unknown>) : {};
  const rate = fields[currency.toLowerCase()];
  const updatedAt = fields.last_updated_at;
  if (
    typeof rate !== 'number' ||
    !Number.isFinite(rate) ||
    rate < 0.00000001 ||
    rate > 1_000_000 ||
    typeof updatedAt !== 'number' ||
    !Number.isSafeInteger(updatedAt) ||
    now - updatedAt * 1000 >= XLM_QUOTE_TTL_MS ||
    updatedAt * 1000 > now + 60_000
  )
    throw new Error('quote-unavailable');
  return Object.freeze({ currency, rate: rate.toFixed(8), updatedAt: updatedAt * 1000, source: 'CoinGecko' });
}
// Approximate fiat display only. Exact ledger quantities are never converted back from this value.
export function estimateFiat(amount: string, rate: string): string | undefined {
  const amountMatch = /^(\d{1,30})(?:\.(\d{1,7}))?$/.exec(amount);
  const rateMatch = /^(\d{1,7})\.(\d{8})$/.exec(rate);
  if (!amountMatch || !rateMatch) return undefined;
  const stroops = BigInt(amountMatch[1]! + (amountMatch[2] ?? '').padEnd(7, '0'));
  const price = BigInt(rateMatch[1]! + rateMatch[2]!);
  const cents = (stroops * price + 5_000_000_000_000n) / 10_000_000_000_000n;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

// An explicit fiat draft is converted directly from the quoted rate, never from
// the rounded two-decimal display returned by estimateFiat.
export function xlmAmountFromFiat(
  value: string,
  quote: XlmQuote,
  currency: FiatCurrency,
  now: number,
): string | undefined {
  const fiat = /^(\d{1,20})(?:[.,](\d{1,2}))?$/.exec(value);
  const rate = /^(\d{1,7})\.(\d{8})$/.exec(quote.rate);
  if (
    !fiat ||
    !rate ||
    quote.currency !== currency ||
    quote.source !== 'CoinGecko' ||
    !Number.isSafeInteger(now) ||
    !Number.isSafeInteger(quote.updatedAt) ||
    quote.updatedAt > now + 60_000 ||
    now - quote.updatedAt >= XLM_QUOTE_TTL_MS
  )
    return undefined;
  const cents = BigInt(fiat[1]! + (fiat[2] ?? '').padEnd(2, '0'));
  const price = BigInt(rate[1]! + rate[2]!);
  if (price === 0n || price > 100_000_000_000_000n) return undefined;
  const stroops = (cents * 10_000_000_000_000n + price / 2n) / price;
  return stroops > 0n && stroops <= MAX_STROOPS ? amount(stroops) : undefined;
}
