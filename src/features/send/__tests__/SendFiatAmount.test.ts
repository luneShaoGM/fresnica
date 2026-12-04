import React from 'react';
import { AppState } from 'react-native';
import type { XlmQuote } from '@capabilities/valuation/xlmQuote';
import { useXlmQuote } from '@features/valuation/useXlmQuote';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeField } from '@ui/components/NativeField';
import { SendFiatAmount } from '../SendFiatAmount';

const mockState: unknown[] = [];
const mockRefs: { current: unknown }[] = [];
const mockEffects: { deps: readonly unknown[]; cleanup?: () => void }[] = [];
let mockS = 0, mockR = 0, mockE = 0;
function mockEffect(fn: () => void | (() => void), deps: readonly unknown[]) {
  const i = mockE++, old = mockEffects[i];
  if (old && deps.length === old.deps.length && deps.every((v, j) => Object.is(v, old.deps[j]))) return;
  old?.cleanup?.();
  const cleanup = fn();
  mockEffects[i] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
}
jest.mock('react', () => ({
  ...jest.requireActual('react'), useEffect: mockEffect, useLayoutEffect: mockEffect, useCallback: (fn: unknown) => fn,
  useRef: (value: unknown) => mockRefs[mockR++] ?? (mockRefs[mockR - 1] = { current: value }),
  useState(value: unknown) {
    const i = mockS++;
    if (!(i in mockState)) mockState[i] = value;
    return [mockState[i], (n: unknown) => { mockState[i] = typeof n === 'function' ? n(mockState[i]) : n; }];
  },
}));
jest.mock('@features/valuation/useXlmQuote', () => ({ useXlmQuote: jest.fn() }));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null, Field: () => null }));
jest.mock('@ui/theme', () => ({ useThemedStyles: () => ({}) }));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));

const time = 1_800_000_000_000;
const quote = (rate = '0.30000000', updatedAt = time): XlmQuote => ({ currency: 'USD', source: 'CoinGecko', rate, updatedAt });
const port = { load: jest.fn() };
const apply = jest.fn();
let live: XlmQuote | undefined;
let routeOwns = true;
let background: (() => void) | undefined;
function draw(provider = port) {
  mockS = mockR = mockE = 0;
  return SendFiatAmount({ quotes: provider, currency: 'USD', capture: () => () => routeOwns, onApply: apply });
}
function find<T extends React.ElementType>(node: React.ReactNode, type: T, label?: string): React.ComponentProps<T> {
  let found: React.ComponentProps<T> | undefined;
  function walk(n: React.ReactNode) {
    if (!React.isValidElement<{ label?: string; children?: React.ReactNode }>(n)) return;
    if (n.type === type && (!label || n.props.label === label)) found = n.props as React.ComponentProps<T>;
    React.Children.forEach(n.props.children, walk);
  }
  walk(node);
  if (!found) throw new Error('Missing element: ' + (label ?? String(type)));
  return found;
}
const button = (label: string) => find(draw(), NativeButton, label);
const press = (b: ReturnType<typeof button>) => (b.onPress as () => void)();
const text = (v: string) => find(draw(), NativeField).onChangeText?.(v);
const open = () => { press(button('request.fiat.open')); draw(); draw(); };

beforeEach(() => {
  jest.useFakeTimers(); jest.setSystemTime(time);
  mockState.length = mockRefs.length = mockEffects.length = 0;
  jest.clearAllMocks(); routeOwns = true; live = quote();
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, cb) => {
    background = () => (cb as (state: string) => void)('background');
    return { remove: jest.fn() };
  });
  jest.mocked(useXlmQuote).mockImplementation((_source, _currency, active) => active ? live : undefined);
});
afterEach(() => {
  mockEffects.forEach(e => e.cleanup?.()); jest.restoreAllMocks(); jest.useRealTimers();
});

it('reads only after opening, uses a pinned rate, rejects superseded input and applies the displayed XLM exactly once', () => {
  draw();
  expect(useXlmQuote).toHaveBeenLastCalledWith(port, 'USD', false);
  open(); text('1');
  const superseded = button('request.fiat.apply');
  text('2.00');
  press(superseded);
  live = quote('0.60000000', time + 1000);
  const current = button('request.fiat.apply');
  expect(current.disabled).toBe(false);
  expect(apply).not.toHaveBeenCalled();
  press(current); press(current);
  expect(apply.mock.calls).toEqual([['6.6666667']]);
});
it('rejects queued Apply at the TTL boundary and requires explicitly adopting a newer quote', () => {
  open(); text('1');
  const old = button('request.fiat.apply');
  jest.setSystemTime(time + 300000);
  press(old);
  expect(apply).not.toHaveBeenCalled();
  expect(button('request.fiat.newQuote').disabled).toBe(true);
  live = quote('1.00000000', time + 300000);
  const adopt = button('request.fiat.newQuote');
  expect(adopt.disabled).toBe(false);
  expect(apply).not.toHaveBeenCalled();
  press(adopt); press(old); expect(apply).not.toHaveBeenCalled();
  press(button('request.fiat.apply'));
  expect(apply.mock.calls).toEqual([['1.0000000']]);
});
it.each(['cancel', 'background', 'route', 'provider'])('retires queued updates on %s without changing the payment draft', reason => {
  open(); text('1.23');
  const pending = button('request.fiat.apply');
  if (reason === 'cancel') press(button('request.fiat.cancel'));
  if (reason === 'background') background?.();
  if (reason === 'route') routeOwns = false;
  if (reason === 'provider') draw({ load: jest.fn() });
  press(pending);
  expect(apply).not.toHaveBeenCalled();
});
it('cannot convert an unavailable quote, negative/sub-stroop or overprecision input', () => {
  live = undefined; open(); text('2');
  expect(button('request.fiat.apply').disabled).toBe(true);
  live = quote(); draw(); draw();
  for (const invalid of ['-1', '0', '0.001', '99999999999999999999']) {
    text(invalid);
    expect(button('request.fiat.apply').disabled).toBe(true);
    press(button('request.fiat.apply'));
  }
  expect(apply).not.toHaveBeenCalled();
});
