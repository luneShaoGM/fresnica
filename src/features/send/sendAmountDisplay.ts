import { stroops } from '@capabilities/stellar/classicAmounts';

// Display only. Never round amounts or derive a reviewed transaction from a label.
export function stripAmountPadding(value: string): string {
  return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
}

export function reviewedSendAmount(exact: string, entered?: string): string {
  if (entered !== undefined) {
    const candidate = entered.trim();
    try {
      if (stroops(candidate) === stroops(exact)) return candidate;
    } catch {
      // A display hint must never replace a different or invalid reviewed amount.
    }
  }
  return stripAmountPadding(exact);
}
