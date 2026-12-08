import { formatSwapFee, swapQuoteRate } from '../swapDisplay';

it('uses exact decimal math for the displayed quote rate and XLM fees only', () => {
  expect(swapQuoteRate('2', '3')).toBe('1.5');
  expect(swapQuoteRate('3', '1')).toBe('0.3333333');
  expect(swapQuoteRate('0', '1')).toBeUndefined();
  expect(swapQuoteRate('100', '0.0000001')).toBeUndefined();
  expect(formatSwapFee('100')).toBe('0.00001 XLM');
  expect(formatSwapFee('1')).toBe('0.0000001 XLM');
});
