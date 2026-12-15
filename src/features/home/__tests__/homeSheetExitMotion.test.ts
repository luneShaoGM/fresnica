import React from 'react';
import { AccessibilityInfo, Animated, Modal, Platform, Pressable, View } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';

import { AccountPickerSheet } from '../../accounts/AccountPickerSheet';
import { AppModal } from '@ui/components/AppModal';
import { BottomSheet } from '@ui/components/BottomSheet';
import { SheetExitMotion } from '@ui/components/BottomSheet/SheetExitMotion';

const mockEffects: Array<() => void | (() => void)> = [];
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: (effect: () => void) => { mockEffects.push(effect); },
  useLayoutEffect: (effect: () => void) => { mockEffects.push(effect); },
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [typeof value === 'function' ? value() : value, jest.fn()],
  useMemo: (factory: () => unknown) => factory(),
}));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));

type Motion = React.ComponentProps<typeof SheetExitMotion>;
type Shell = React.ComponentProps<typeof AppModal>;
function findClose(node: React.ReactNode): (() => void) | undefined {
  if (!React.isValidElement<{ children?: React.ReactNode; accessibilityLabel?: string; onPress?: () => void }>(node)) return;
  if (node.type === Pressable && node.props.accessibilityLabel === 'Close') return node.props.onPress;
  return React.Children.toArray(node.props.children).map(findClose).find(Boolean);
}

async function open({ reduced = false, busy = false, measured = true } = {}) {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  const preference = jest.spyOn(AccessibilityInfo, 'addEventListener');
  const pan = jest.spyOn(Gesture, 'Pan');
  const onClose = jest.fn();
  let finish: ((result: { finished: boolean }) => void) | undefined;
  const stop = jest.fn();
  const start = jest.fn(callback => { finish = callback; });
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue({ start, stop, reset: jest.fn() });
  const picker = AccountPickerSheet({ accounts: [], visible: true, selectedAccountId: 'a',
    isWatchOnlyAccount: () => false, onRequestClose: onClose, onSelectAccount: jest.fn() });
  const shared = BottomSheet({ ...picker.props, closeDisabled: busy }) as React.ReactElement<Motion>;
  expect(shared.type).toBe(SheetExitMotion);
  const shell = SheetExitMotion(shared.props) as React.ReactElement<Shell>;
  expect(shell.type).toBe(AppModal);
  const native = AppModal(shell.props);
  expect(native.type).toBe(Modal);
  const cleanups = mockEffects.map(effect => effect());
  await Promise.resolve();
  if (measured) shell.props.exitMotion!.measure({ nativeEvent: { layout: { height: 260 } } } as never);
  type Surface = React.ComponentProps<typeof View>;
  function surface(node: React.ReactNode): Surface | undefined {
    if (!React.isValidElement<Surface>(node)) return;
    if (node.props.onStartShouldSetResponderCapture) return node.props;
    return React.Children.toArray(node.props.children).map(surface).find(Boolean);
  }
  const body = surface(native)!;
  const drag = (distance: number) => {
    const handlers = pan.mock.results.at(-1)!.value.handlers;
    handlers.onBegin?.({ absoluteX: 0, absoluteY: 0 } as never);
    handlers.onStart?.({ absoluteX: 0, absoluteY: 12 } as never);
    handlers.onEnd?.({ absoluteY: distance, velocityY: 0 } as never, true);
  };
  const reduceMotion = () => {
    const change = preference.mock.calls.filter(call => call[0] === 'reduceMotionChanged').at(-1)?.[1] as (value: boolean) => void;
    change(true);
  };
  return { onClose, body, drag, reduceMotion, timing, stop, finish: (finished: boolean) => finish?.({ finished }),
    dismiss: findClose(shell.props.swipeHeader)!, back: () => native.props.onRequestClose?.({} as never),
    dispose: () => { for (const cleanup of cleanups) cleanup?.(); } };
}

beforeEach(() => { mockEffects.length = 0; });
afterEach(() => { jest.restoreAllMocks(); });

it('slides the Home account selector on × or Back and releases one close only when the panel exits', async () => {
  const flow = await open();
  const key = { stopPropagation: jest.fn() };
  flow.body.onClickCapture?.(key as never);
  expect(key.stopPropagation).not.toHaveBeenCalled();
  flow.dismiss();
  flow.body.onClickCapture?.(key as never);
  expect(key.stopPropagation).toHaveBeenCalledTimes(1);
  expect(flow.body.onStartShouldSetResponderCapture?.({} as never)).toBe(true);
  flow.back();
  expect(flow.timing).toHaveBeenCalledTimes(1);
  expect(flow.timing.mock.calls[0][1]).toMatchObject({ toValue: 1, duration: 180, useNativeDriver: true });
  expect(flow.onClose).not.toHaveBeenCalled();
  flow.finish(true);
  flow.back();
  expect(flow.onClose).toHaveBeenCalledTimes(1);
  flow.dispose();
});

it.each([{ reduced: true }, { measured: false }])('closes without extra motion when %p', async options => {
  const flow = await open(options);
  flow.back();
  expect(flow.timing).not.toHaveBeenCalled();
  expect(flow.onClose).toHaveBeenCalledTimes(1);
  flow.dispose();
});

it('blocks Back while busy and stops a pending exit before an old native completion can close anything', async () => {
  const busy = await open({ busy: true });
  busy.back();
  expect(busy.onClose).not.toHaveBeenCalled();
  expect(busy.timing).not.toHaveBeenCalled();
  busy.dispose();
  jest.restoreAllMocks();
  mockEffects.length = 0;
  const flow = await open();
  flow.back();
  flow.dispose();
  flow.finish(true);
  expect(flow.stop).toHaveBeenCalledTimes(1);
  expect(flow.onClose).not.toHaveBeenCalled();
});

it('rebounds on a short drag, then exits on a long drag without a second rebound', async () => {
  const flow = await open();
  const spring = jest.spyOn(Animated, 'spring').mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
  flow.drag(48);
  expect(spring).toHaveBeenCalledTimes(1);
  expect(flow.timing).not.toHaveBeenCalled();
  flow.drag(128);
  expect(spring).toHaveBeenCalledTimes(1);
  expect(flow.timing).toHaveBeenCalledTimes(1);
  flow.finish(true);
  expect(flow.onClose).toHaveBeenCalledTimes(1);
  flow.dispose();
});

it('stops in-flight motion immediately if the system enables reduced motion', async () => {
  const flow = await open();
  flow.dismiss();
  flow.reduceMotion();
  expect(flow.stop).toHaveBeenCalledTimes(1);
  expect(flow.onClose).toHaveBeenCalledTimes(1);
  flow.finish(true);
  expect(flow.onClose).toHaveBeenCalledTimes(1);
  flow.dispose();
});
