import React from 'react';
import { AccessibilityInfo, Animated, AppState, Modal, View } from 'react-native';
import { AccountPickerSheet } from '../../accounts/AccountPickerSheet';
import { AppModal } from '@ui/components/AppModal';
import { BottomSheet } from '@ui/components/BottomSheet';
import { SheetPresentationMotion, type SheetPresentation } from '@ui/components/BottomSheet/SheetPresentationMotion';

const mockEffects: Array<() => void | (() => void)> = [];
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: (effect: () => void) => { mockEffects.push(effect); },
  useLayoutEffect: (effect: () => void) => { mockEffects.push(effect); },
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [typeof value === 'function' ? value() : value, jest.fn()],
  useMemo: (factory: () => unknown) => factory(),
  useCallback: (callback: unknown) => callback,
}));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));

async function prepare({ reduced = false, disabled = false, animateClose = true } = {}) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  const preference = jest.spyOn(AccessibilityInfo, 'addEventListener');
  const lifecycle = jest.spyOn(AppState, 'addEventListener');
  const onClose = jest.fn();
  let complete: ((result: { finished: boolean }) => void) | undefined;
  const stop = jest.fn();
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue({
    start: callback => { complete = callback; }, stop, reset: jest.fn(),
  });
  let motion!: SheetPresentation;
  SheetPresentationMotion({ visible: true, disabled, animateClose, onClose,
    children: value => { motion = value; return React.createElement(View); },
  });
  const cleanups = mockEffects.map(effect => effect());
  await Promise.resolve();
  return {
    motion, onClose, timing, stop,
    measure: () => motion.measure({ nativeEvent: { layout: { height: 260 } } } as never),
    show: motion.onShow,
    finish: (finished = true) => complete?.({ finished }),
    reduce: () => {
      const callback = preference.mock.calls.filter(call => call[0] === 'reduceMotionChanged').at(-1)?.[1] as (value: boolean) => void;
      callback(true);
    },
    state: (state: 'background' | 'active' | 'inactive') => {
      const callback = lifecycle.mock.calls.filter(call => call[0] === 'change').at(-1)?.[1] as (value: typeof state) => void;
      callback(state);
    },
    dispose: () => cleanups.forEach(cleanup => cleanup?.()),
  };
}
beforeEach(() => { mockEffects.length = 0; });
afterEach(() => { jest.restoreAllMocks(); });

it('waits for both positive layout and the transparent native host before showing content', async () => {
  const flow = await prepare();
  expect(flow.motion.blocksInteraction()).toBe(true);
  flow.measure();
  expect(flow.timing).not.toHaveBeenCalled();
  flow.show();
  expect(flow.timing).toHaveBeenCalledTimes(1);
  expect(flow.timing.mock.calls[0][1]).toMatchObject({ toValue: 0, duration: 180, useNativeDriver: true });
  expect(flow.motion.blocksInteraction()).toBe(true);
  flow.finish();
  expect(flow.motion.blocksInteraction()).toBe(false);
  flow.measure(); flow.show();
  expect(flow.timing).toHaveBeenCalledTimes(1);
  flow.dispose();
});

it('supports native onShow arriving before layout, then closes once after the exit animation', async () => {
  const flow = await prepare();
  flow.show(); expect(flow.timing).not.toHaveBeenCalled();
  flow.measure(); flow.finish();
  flow.motion.dismiss(); flow.motion.dismiss();
  expect(flow.timing).toHaveBeenCalledTimes(2);
  expect(flow.timing.mock.calls[1][1]).toMatchObject({ toValue: 1, duration: 180, useNativeDriver: true });
  expect(flow.motion.blocksInteraction()).toBe(true);
  expect(flow.onClose).not.toHaveBeenCalled();
  flow.finish(); flow.motion.dismiss();
  expect(flow.onClose).toHaveBeenCalledTimes(1);
  flow.dispose();
});

it('does not delay sensitive cancellation and respects busy, even on Back before layout', async () => {
  const immediate = await prepare({ animateClose: false });
  immediate.motion.dismiss(); immediate.motion.dismiss();
  expect(immediate.onClose).toHaveBeenCalledTimes(1);
  expect(immediate.timing).not.toHaveBeenCalled();
  immediate.dispose();
  mockEffects.length = 0;
  const busy = await prepare({ disabled: true });
  busy.motion.dismiss();
  expect(busy.onClose).not.toHaveBeenCalled();
  busy.dispose();
});

it('reduced motion still waits for layout but does not animate, and repeated close is ignored', async () => {
  const flow = await prepare({ reduced: true });
  flow.show(); flow.measure();
  expect(flow.motion.blocksInteraction()).toBe(false);
  expect(flow.timing).not.toHaveBeenCalled();
  flow.motion.dismiss(); flow.motion.dismiss();
  expect(flow.onClose).toHaveBeenCalledTimes(1);
  flow.dispose();
});

it('stops old exit callbacks on external unmount and completes a reduced-motion close exactly once', async () => {
  const first = await prepare();
  first.show(); first.measure(); first.finish(); first.motion.dismiss();
  first.dispose(); first.finish();
  expect(first.stop).toHaveBeenCalledTimes(1);
  expect(first.onClose).not.toHaveBeenCalled();
  mockEffects.length = 0;
  const next = await prepare();
  next.show(); next.measure(); next.finish(); next.motion.dismiss(); next.reduce(); next.finish();
  expect(next.onClose).toHaveBeenCalledTimes(1);
  next.dispose();
});

it('background interrupts old motion without delivering a stale callback; inactive system dialogs do not', async () => {
  const flow = await prepare();
  flow.show(); flow.measure(); flow.finish();
  flow.state('inactive');
  expect(flow.motion.blocksInteraction()).toBe(false);
  flow.motion.dismiss();
  flow.state('background');
  flow.finish();
  expect(flow.onClose).not.toHaveBeenCalled();
  expect(flow.motion.blocksInteraction()).toBe(true);
  flow.state('active');
  expect(flow.motion.blocksInteraction()).toBe(false);
  flow.motion.dismiss(); flow.finish();
  expect(flow.onClose).toHaveBeenCalledTimes(1);
  flow.dispose();
});

it('all ordinary and sensitive business sheets share a single transparent native animation-free frame', () => {
  const picker = AccountPickerSheet({ accounts: [], visible: true, selectedAccountId: 'a',
    isWatchOnlyAccount: () => false, onRequestClose: jest.fn(), onSelectAccount: jest.fn() });
  for (const animateUserClose of [true, false]) {
    const owner = BottomSheet({ ...picker.props, animateUserClose }) as React.ReactElement<React.ComponentProps<typeof SheetPresentationMotion>>;
    expect(owner.type).toBe(SheetPresentationMotion);
    expect(owner.props.animateClose).toBe(animateUserClose);
    const frame = SheetPresentationMotion(owner.props) as React.ReactElement<React.ComponentProps<typeof AppModal>>;
    expect(frame.type).toBe(AppModal);
    const native = AppModal(frame.props);
    expect(native.type).toBe(Modal);
    expect(native.props).toMatchObject({ animationType: 'none', transparent: true });
    expect(native.props.onShow).toBe(frame.props.exitMotion?.onShow);
  }
});
