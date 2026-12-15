import { AccessibilityInfo, Animated, Pressable, StyleSheet } from 'react-native';
import { AppSwitch, AppSwitchIndicator } from '../AppSwitch';
import { defaultTheme } from '@ui/theme';
import { interfaceFlowTheme } from '@ui/theme/interfaceFlowTheme';

const mockEffects: Array<() => void | (() => void)> = [];
const mockMotion = jest.fn();
let mockAnimate: boolean, mockPrevious: boolean;
let mockTheme = defaultTheme;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: (effect: () => void) => { mockEffects.push(effect); },
  useMemo: (factory: () => unknown) => factory(),
  useRef: () => ({ current: mockPrevious }),
  useState: (initial: unknown) => typeof initial === 'function' ? [initial(), jest.fn()] : [mockAnimate, mockMotion],
}));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(mockTheme ?? actual.defaultTheme) };
});
beforeEach(() => { mockEffects.length = 0; mockAnimate = false; mockPrevious = false; mockMotion.mockClear(); });
afterEach(() => jest.restoreAllMocks());

it('has one labeled 44dp switch target; disabled switches cannot mutate', () => {
  const onValueChange = jest.fn();
  const render = (value: boolean, disabled?: boolean) => AppSwitch({ value, disabled, onValueChange, accessibilityLabel: 'Setting', accessibilityHint: 'Details' });
  const control = render(false);
  expect(control.type).toBe(Pressable);
  expect(control.props).toMatchObject({ accessibilityRole: 'switch', accessibilityLabel: 'Setting', accessibilityHint: 'Details', accessibilityState: { checked: false, disabled: false } });
  expect(StyleSheet.flatten(control.props.style({ pressed: false }))).toMatchObject({ minWidth: 44, minHeight: 44 });
  expect(control.props.children.type).toBe(AppSwitchIndicator);
  control.props.onPress();
  expect(onValueChange).toHaveBeenCalledWith(true);
  const disabled = render(true, true);
  expect(disabled.props.accessibilityState).toEqual({ checked: true, disabled: true });
  expect(disabled.props.onPress).toBeUndefined();
});

it.each(['light', 'dark'] as const)('draws the same 44×28 silhouette / 20dp thumb using the %s theme', mode => {
  mockTheme = interfaceFlowTheme({ ...defaultTheme, statusBarContent: mode === 'dark' ? 'light' : 'dark' });
  for (const value of [false, true]) {
    const track = AppSwitchIndicator({ value });
    expect(track.props).toMatchObject({ accessible: false, accessibilityElementsHidden: true, pointerEvents: 'none', importantForAccessibility: 'no-hide-descendants' });
    expect(StyleSheet.flatten(track.props.style)).toMatchObject({ width: 44, height: 28, padding: 4, backgroundColor: value ? mockTheme.colors.actionPrimary : mockTheme.colors.border });
    expect(StyleSheet.flatten(track.props.children.props.style)).toMatchObject({ width: 20, height: 20, backgroundColor: defaultTheme.colors.switchThumb });
  }
});

it.each([false, true])('animates a change only when motion is allowed (%s)', allowed => {
  mockAnimate = allowed;
  const start = jest.fn(), stop = jest.fn();
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue({ start, stop, reset: jest.fn() });
  AppSwitchIndicator({ value: true });
  const cleanup = mockEffects[1]();
  if (allowed) {
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, duration: 150, useNativeDriver: true }));
    expect(start).toHaveBeenCalledTimes(1);
    if (typeof cleanup === 'function') cleanup();
    expect(stop).toHaveBeenCalledTimes(1);
  } else expect(timing).not.toHaveBeenCalled();
});

it('honours a newer live reduce-motion preference over a late initial read', async () => {
  let complete!: (reduced: boolean) => void;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(new Promise(done => { complete = done; }));
  const subscribe = jest.spyOn(AccessibilityInfo, 'addEventListener');
  AppSwitchIndicator({ value: false });
  const cleanup = mockEffects[0]();
  const change = subscribe.mock.calls.find(call => call[0] === 'reduceMotionChanged')![1] as (reduced: boolean) => void;
  change(true);
  complete(false);
  await Promise.resolve();
  expect(mockMotion.mock.calls).toEqual([[false]]);
  if (typeof cleanup === 'function') cleanup();
});

it('draws feedback on just an embedded indicator, preserving the separate disabled appearance', () => {
  expect(StyleSheet.flatten(AppSwitchIndicator({ value: true, pressed: true }).props.style)).toHaveProperty('opacity', 0.82);
  expect(StyleSheet.flatten(AppSwitchIndicator({ value: true, pressed: true, disabled: true }).props.style)).toHaveProperty('opacity', 0.55);
  expect(StyleSheet.flatten(AppSwitchIndicator({ value: true }).props.style)).not.toHaveProperty('opacity');
});
