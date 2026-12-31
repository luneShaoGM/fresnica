import React from 'react';
import {
  Animated,
  Modal,
  Keyboard,
  KeyboardAvoidingView,
  Text,
  TextInput,
  View,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppModal } from '../AppModal';
import { SelectOverlayHost } from '../../SelectField/SelectOverlay';
import { AndroidKeyboardViewport } from '../AndroidKeyboardViewport';
import { bottomSheetContentScrollStyle } from '../../BottomSheet';
import { createAppearanceTheme } from '../../../theme/appearanceTheme';

let mockActiveTheme: ReturnType<typeof createAppearanceTheme> | undefined;
let mockOffset: Animated.Value;
let mockDismissDispatched: { current: boolean };
const mockEffects: Array<() => void> = [];

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useRef: (initial: unknown) =>
    initial === false ? mockDismissDispatched : {
      current: initial instanceof jest.requireActual('react-native').Animated.Value ? mockOffset : initial,
    },
  useMemo: (factory: () => unknown) => factory(),
  useEffect: (effect: () => void) => {
    mockEffects.push(effect);
  },
}));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(mockActiveTheme ?? actual.defaultTheme),
  };
});

type ElementProps = {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityHint?: string;
  accessibilityActions?: React.ComponentProps<typeof View>['accessibilityActions'];
  accessible?: boolean;
  accessibilityElementsHidden?: boolean;
  pointerEvents?: React.ComponentProps<typeof View>['pointerEvents'];
  onLayout?: React.ComponentProps<typeof View>['onLayout'];
  importantForAccessibility?: string;
  focusable?: boolean;
  onAccessibilityAction?: React.ComponentProps<typeof View>['onAccessibilityAction'];
  onAccessibilityTap?: () => void;
  gesture?: unknown;
  behavior?: React.ComponentProps<typeof KeyboardAvoidingView>['behavior'];
  onPress?: () => void;
  onClick?: (event: NativeSyntheticEvent<{ pointerType?: string }>) => void;
  onAccessibilityEscape?: () => void;
  edges?: readonly string[];
};

function elements(root: React.ReactNode): React.ReactElement<ElementProps>[] {
  if (!React.isValidElement<ElementProps>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(elements)];
}

function surfaceStyle(presentation: 'sheet' | 'dialog', swipeToDismiss: boolean) {
  const element = elements(AppModal({ visible: true, presentation, swipeToDismiss, onRequestClose: jest.fn() })).find(
    item => item.type === Animated.View,
  );
  if (!element) throw new Error('Missing AppModal animated surface');
  return StyleSheet.flatten(element.props.style) ?? {};
}

beforeEach(() => {
  mockActiveTheme = undefined;
  jest.clearAllMocks();
  mockEffects.length = 0;
  mockOffset = new Animated.Value(0);
  mockDismissDispatched = { current: false };
});

describe('content-sized Actions sheet', () => {
  function renderSheet(visible = true) {
    const close = jest.fn();
    const root = AppModal({
      visible,
      presentation: 'sheet',
      animationType: 'slide',
      swipeToDismiss: true,
      contentSized: true,
      closeLabel: 'Close Actions',
      dragDismissLabel: 'Drag Actions',
      dismissHandlePanelLabel: 'Actions',
      onRequestClose: close,
      children: React.createElement(ScrollView),
    });
    return { root, close, nodes: elements(root) };
  }

  it('caps the content-sized surface and lets scroll content shrink inside side/bottom safe areas', () => {
    const { root, nodes } = renderSheet();
    expect(root.type).toBe(Modal);
    expect(root.props.animationType).toBe('slide');
    const surface = nodes.find(node => node.type === Animated.View)!;
    expect(StyleSheet.flatten(surface.props.style)).toMatchObject({ height: 'auto', maxHeight: '88%', flexShrink: 1 });
    const content = nodes.find(node => node.type === SafeAreaView)!;
    expect(content.props.edges).toEqual(['right', 'bottom', 'left']);
    expect(StyleSheet.flatten(content.props.style)).toMatchObject({ flex: 0, flexShrink: 1 });
    expect(nodes.some(node => node.type === ScrollView)).toBe(true);
    expect(nodes.some(node => node.type === Text)).toBe(false);
    expect(content.props).toMatchObject({ accessibilityLabel: 'Actions', accessible: false });
    const dragRegion = nodes.find(node => node.type === GestureDetector);
    expect(elements(dragRegion).map(node => node.props.accessibilityLabel).filter(Boolean)).toEqual(['Close Actions']);
    const scrim = nodes.filter(node => node.type === Pressable);
    expect(scrim).toHaveLength(1);
    expect(scrim[0]?.props).toMatchObject({ accessible: false, importantForAccessibility: 'no' });
    expect(scrim[0]?.props.accessibilityLabel).toBeUndefined();
  });

  it.each(['scrim', 'escape', 'back'] as const)('dismisses via %s only once per presentation', route => {
    const { root, nodes, close } = renderSheet();
    const act = () => {
      if (route === 'scrim') nodes.find(node => node.type === Pressable)?.props.onPress?.();
      else if (route === 'escape') nodes.find(node => node.type === SafeAreaView)?.props.onAccessibilityEscape?.();
      else root.props.onRequestClose?.({} as never);
    };
    act();
    act();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('routes an Android native Enter/DPAD click but not pointer or descendant clicks', () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const { close, nodes } = renderSheet();
      const handle = nodes.find(node => node.props.accessibilityLabel === 'Close Actions');
      expect(handle?.props.focusable).toBe(true);
      const click = handle?.props.onClick;

      // RN's ViewGroupClickEvent dispatches an empty payload, unlike the
      // JSPointerDispatcher's topClick, which includes pointerType.
      const event = (nativeEvent: { pointerType?: string }, target = 7) =>
        ({ nativeEvent, target, currentTarget: 7 }) as NativeSyntheticEvent<{ pointerType?: string }>;
      expect(click).toBeDefined();
      click?.(event({ pointerType: 'touch' }));
      click?.(event({ pointerType: 'mouse' }));
      click?.(event({}, 8));
      expect(close).not.toHaveBeenCalled();
      click?.(event({}));
      click?.(event({})); // Native key-repeat or a second activation while closing.
      handle?.props.onAccessibilityAction?.({ nativeEvent: { actionName: 'activate' } } as never);
      expect(close).toHaveBeenCalledTimes(1);

      renderSheet(false);
      mockEffects.splice(0).forEach(run => run());
      const reopened = renderSheet();
      reopened.nodes.find(node => node.props.accessibilityLabel === 'Close Actions')?.props.onClick?.(event({}));
      expect(reopened.close).toHaveBeenCalledTimes(1);
    } finally {
      os.restore();
    }
  });

  it.each(['android', 'ios'] as const)('focuses and activates the existing handle on %s', platform => {
    const os = jest.replaceProperty(Platform, 'OS', platform);
    try {
      const { close, nodes } = renderSheet();
      const handle = nodes.find(node => node.props.accessibilityLabel === 'Close Actions');
      expect(handle?.type).toBe(View);
      expect(handle?.props).toMatchObject({ accessible: true, focusable: true, accessibilityRole: 'button', accessibilityHint: 'Drag Actions' });
      if (platform === 'android') {
        expect(handle?.props.accessibilityActions).toEqual([{ name: 'activate', label: 'Close Actions' }]);
        handle?.props.onAccessibilityAction?.({ nativeEvent: { actionName: 'other' } } as never);
        expect(close).not.toHaveBeenCalled();
        handle?.props.onAccessibilityAction?.({ nativeEvent: { actionName: 'activate' } } as never);
      } else {
        expect(handle?.props.accessibilityActions).toBeUndefined();
        expect(handle?.props.onClick).toBeUndefined();
        handle?.props.onAccessibilityTap?.();
      }
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      os.restore();
    }
  });

  it('lets the existing pan win over tap and attaches both gestures to the handle', () => {
    const newPan = jest.spyOn(Gesture, 'Pan');
    const newTap = jest.spyOn(Gesture, 'Tap');
    const { close, nodes } = renderSheet();
    const [panRegion, tapRegion] = nodes.filter(node => node.type === GestureDetector);
    const pan = newPan.mock.results.at(-1)!.value;
    const tap = newTap.mock.results.at(-1)!.value;
    expect(panRegion?.props.gesture).toBe(pan);
    expect(tapRegion?.props.gesture).toBe(tap);
    expect(elements(tapRegion).some(node => node.props.accessibilityLabel === 'Close Actions')).toBe(true);
    expect(tap.config).toMatchObject({ maxDist: 8, requireToFail: [pan] });
    pan.handlers.onBegin?.({ absoluteX: 100, absoluteY: 200 } as never);
    pan.handlers.onStart?.({ absoluteX: 100, absoluteY: 212 } as never);
    pan.handlers.onEnd?.({ absoluteY: 252, velocityY: 100 } as never, true);
    tap.handlers.onEnd?.({} as never, false);
    expect(close).not.toHaveBeenCalled();
    tap.handlers.onEnd?.({} as never, true);
    tap.handlers.onEnd?.({} as never, true);
    expect(close).toHaveBeenCalledTimes(1);

    renderSheet(false);
    mockEffects.splice(0).forEach(run => run());
    const reopened = renderSheet();
    const nextPan = newPan.mock.results.at(-1)!.value;
    nextPan.handlers.onBegin?.({ absoluteX: 100, absoluteY: 200 } as never);
    nextPan.handlers.onStart?.({ absoluteX: 100, absoluteY: 212 } as never);
    nextPan.handlers.onEnd?.({ absoluteY: 336, velocityY: 100 } as never, true);
    expect(reopened.close).toHaveBeenCalledTimes(1);
  });

  it('does not change the fixed-height or fade defaults of existing sheet consumers', () => {
    const root = AppModal({ visible: true, presentation: 'sheet', swipeToDismiss: true, onRequestClose: jest.fn() });
    expect(root.props.animationType).toBe('fade');
    const surface = elements(root).find(node => node.type === Animated.View)!;
    expect(StyleSheet.flatten(surface.props.style)?.height).toBe('88%');
    expect(elements(root).filter(node => node.type === GestureDetector)).toHaveLength(1);
    expect(elements(root).filter(node => node.type === Pressable)).toHaveLength(1);
    expect(elements(root).some(node => node.props.accessibilityLabel === 'Drag down to close')).toBe(true);
  });

  it('uses the same background across the sheet shell, handle and bottom safe area in light and dark themes', () => {
    for (const dark of [false, true]) {
      const theme = createAppearanceTheme(dark);
      mockActiveTheme = theme;
      const sheet = AppModal({
        visible: true,
        presentation: 'sheet',
        swipeToDismiss: true,
        sheetBackground: 'background',
        onRequestClose: jest.fn(),
      });
      const nodes = elements(sheet);
      const surface = nodes.find(node => node.type === Animated.View)!;
      expect(StyleSheet.flatten(surface.props.style)?.backgroundColor).toBe(theme.colors.background);
      const safeArea = nodes.find(node => node.type === SafeAreaView)!;
      expect(safeArea.props.edges).toEqual(['bottom']);
      // The transparent handle and safe-area inset inherit the same parent background.
      expect(StyleSheet.flatten(safeArea.props.style)?.backgroundColor).toBeUndefined();
      expect(nodes.some(node => node.props.accessibilityLabel === 'Drag down to close')).toBe(true);
      expect(surfaceStyle('sheet', true).backgroundColor).toBe(theme.colors.surface);
      expect(surfaceStyle('dialog', false).backgroundColor).toBe(theme.colors.surface);
    }
  });

  it.each([
    [9, 110, 0, false],
    [9, 111, 0, true],
    [80, 110, 0, false],
    [80, 111, 0, true],
    [10, 16, 1300, false],
    [10, 17, 1300, true],
  ])(
    'uses full physical distance after activation at %s dp: total=%s velocity=%s',
    (activation, total, velocity, dismissed) => {
      const createPan = jest.spyOn(Gesture, 'Pan');
      jest
        .spyOn(Animated, 'spring')
        .mockReturnValue({ start: jest.fn() } as unknown as ReturnType<typeof Animated.spring>);
      const { close } = renderSheet();
      const gesture = createPan.mock.results[createPan.mock.results.length - 1]!.value;
      gesture.handlers.onBegin?.({ absoluteX: 100, absoluteY: 200 } as never);
      gesture.handlers.onStart?.({ absoluteX: 100, absoluteY: 200 + activation, translationY: 0 } as never);
      gesture.handlers.onUpdate?.({
        absoluteX: 100,
        absoluteY: 200 + total,
        translationY: total - activation,
      } as never);
      gesture.handlers.onEnd?.(
        { absoluteX: 100, absoluteY: 200 + total, translationY: total - activation, velocityY: velocity } as never,
        true,
      );
      expect(close).toHaveBeenCalledTimes(dismissed ? 1 : 0);
    },
  );

  it('keeps short, upward and horizontal handle movement from dismissing; resets before reopen', () => {
    const createPan = jest.spyOn(Gesture, 'Pan');
    const springStart = jest.fn();
    jest
      .spyOn(Animated, 'spring')
      .mockReturnValue({ start: springStart } as unknown as ReturnType<typeof Animated.spring>);
    const { close } = renderSheet();
    const gesture = createPan.mock.results[createPan.mock.results.length - 1]!.value;
    expect(gesture.config).toMatchObject({
      activeOffsetYEnd: 8,
      failOffsetYStart: -8,
    });
    expect(gesture.config.failOffsetXStart).toBeUndefined();
    expect(gesture.config.failOffsetXEnd).toBeUndefined();
    const activate = (dx: number, dy: number) => {
      gesture.handlers.onBegin?.({ absoluteX: 100, absoluteY: 200 } as never);
      gesture.handlers.onStart?.({
        absoluteX: 100 + dx,
        absoluteY: 200 + dy,
        translationX: 0,
        translationY: 0,
      } as never);
    };

    // Native activation resets translation; both axes can cross 8dp in the same move.
    const move = jest.spyOn(mockOffset, 'setValue');
    activate(24, 10);
    gesture.handlers.onUpdate?.({ absoluteY: 350, translationY: 140 } as never);
    gesture.handlers.onEnd?.({ absoluteY: 350, translationY: 140, velocityY: 1500 } as never, true);
    expect(move).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(springStart).not.toHaveBeenCalled();

    activate(10, 24);
    gesture.handlers.onUpdate?.({ absoluteY: 264, translationY: 40 } as never);
    expect(move).toHaveBeenCalledWith(64);
    gesture.handlers.onEnd?.({ absoluteY: 264, translationY: 40, velocityY: 200 } as never, true);
    activate(0, 12);
    gesture.handlers.onEnd?.({ absoluteY: 332, translationY: 120, velocityY: 200 } as never, false);
    expect(springStart).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();
    activate(10, 24);
    gesture.handlers.onEnd?.({ absoluteY: 344, translationY: 120, velocityY: 200 } as never, true);
    expect(close).toHaveBeenCalledTimes(1);
    expect(springStart).toHaveBeenCalledTimes(3);

    mockEffects.length = 0;
    const reset = jest.spyOn(mockOffset, 'setValue');
    renderSheet(false);
    mockEffects.splice(0).forEach(run => run());
    expect(reset).toHaveBeenCalledWith(0);
    renderSheet(true);
    expect(createPan.mock.results[createPan.mock.results.length - 1]!.value.config.enabled).toBe(true);
  });
});
afterEach(() => jest.restoreAllMocks());

describe('AppModal sheet-to-dialog drag handoff', () => {
  it('does not move the dialog while a short sheet-drag rebound is still pending', () => {
    const createPan = jest.spyOn(Gesture, 'Pan');
    const animationStart = jest.fn();
    jest
      .spyOn(Animated, 'spring')
      .mockReturnValue({ start: animationStart } as unknown as ReturnType<typeof Animated.spring>);
    const stop = jest.spyOn(mockOffset, 'stopAnimation');
    const reset = jest.spyOn(mockOffset, 'setValue');

    const sheetStyle = surfaceStyle('sheet', true);
    expect(sheetStyle.transform).toEqual([{ translateY: mockOffset }]);
    mockEffects.splice(0).forEach(run => run());

    mockOffset.setValue(40);
    const gesture = createPan.mock.results[createPan.mock.results.length - 1]!.value;
    gesture.handlers.onBegin?.({ absoluteX: 100, absoluteY: 200 } as never);
    gesture.handlers.onStart?.({ absoluteX: 100, absoluteY: 212 } as never);
    gesture.handlers.onEnd?.({ absoluteY: 252, translationY: 40, velocityY: 250 } as never, true);
    expect(animationStart).toHaveBeenCalledTimes(1);

    const dialogStyle = surfaceStyle('dialog', false);
    // The dialog must be centered on its very first render, before effects run.
    expect(dialogStyle.transform).toBeUndefined();
    mockEffects.splice(0).forEach(run => run());
    expect(stop).toHaveBeenCalled();
    expect(reset).toHaveBeenCalledWith(0);
    expect(surfaceStyle('sheet', true).transform).toEqual([{ translateY: mockOffset }]);
  });

  it.each([false, true])('keeps header dragging separate from body scrolling with contentSized=%s', contentSized => {
    const onClose = jest.fn();
    const header = React.createElement(Pressable, { accessibilityRole: 'button', onPress: onClose });
    const body = React.createElement(ScrollView);
    const createPan = jest.spyOn(Gesture, 'Pan');
    const modal = AppModal({
      visible: true,
      presentation: 'sheet',
      swipeToDismiss: true,
      swipeHeader: header,
      contentSized,
      dragDismissLabel: '向下拖动关闭',
      onRequestClose: onClose,
      children: body,
    });

    const modalRoot = elements(modal).find(item => item.type === GestureHandlerRootView);
    const dragRegion = elements(modalRoot).find(item => item.type === GestureDetector);
    expect(dragRegion).toBeDefined();
    expect(elements(dragRegion).some(item => item.type === Pressable)).toBe(true);
    expect(elements(dragRegion).some(item => item.type === ScrollView)).toBe(false);
    expect(elements(dragRegion).some(item => item.props.accessibilityLabel === '向下拖动关闭')).toBe(true);
    expect(elements(modal).some(item => item.type === ScrollView)).toBe(true);
    expect(header.props.onPress).toBe(onClose);
    const gesture = createPan.mock.results[createPan.mock.results.length - 1]!.value;
    expect(dragRegion?.props.gesture).toBe(gesture);
    gesture.handlers.onBegin?.({ absoluteX: 100, absoluteY: 200 } as never);
    gesture.handlers.onStart?.({ absoluteX: 100, absoluteY: 212 } as never);
    gesture.handlers.onEnd?.({ absoluteY: 336, translationY: 124, velocityY: 250 } as never, true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('explicit Android keyboard avoidance', () => {
  it.each([
    { platform: 'android' as const, presentation: 'dialog' as const },
    { platform: 'android' as const, presentation: 'sheet' as const },
    { platform: 'ios' as const, presentation: 'dialog' as const },
    { platform: 'ios' as const, presentation: 'sheet' as const },
  ])('keeps the existing $platform $presentation scroller and dismissal callback', ({ platform, presentation }) => {
    jest.replaceProperty(Platform, 'OS', platform);
    const close = jest.fn();
    const body = React.createElement(ScrollView, { keyboardShouldPersistTaps: 'handled' });
    const root = AppModal({
      visible: true,
      presentation,
      avoidAndroidKeyboard: true,
      onRequestClose: close,
      children: body,
    });
    const nodes = elements(root);
    expect(nodes.some(node => node.type === AndroidKeyboardViewport)).toBe(platform === 'android');
    expect(nodes.some(node => node.type === KeyboardAvoidingView)).toBe(false);
    const scrollers = nodes.filter(node => node.type === ScrollView);
    expect(scrollers).toHaveLength(1);
    expect(scrollers[0].props).toEqual(body.props);
    root.props.onRequestClose();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('scrollable dialog', () => {
  it.each([
    { presentation: 'dialog' as const, scrollable: false },
    { presentation: 'sheet' as const, scrollable: true },
  ])('keeps existing $presentation content outside opt-in keyboard avoidance', props => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const body = React.createElement(ScrollView);
    const root = AppModal({ visible: true, onRequestClose: jest.fn(), children: body, ...props });
    const nodes = elements(root);
    expect(nodes.some(node => node.type === KeyboardAvoidingView || node.type === AndroidKeyboardViewport)).toBe(false);
    const scrollers = nodes.filter(node => node.type === ScrollView);
    expect(scrollers).toHaveLength(1);
    expect(scrollers[0].props).toEqual(body.props);
  });

  it.each([
    ['ios', 'padding'],
    ['android', undefined],
  ] as const)('keeps long content together with %s keyboard avoidance', (platform, behavior) => {
    jest.replaceProperty(Platform, 'OS', platform);
    const confirm = jest.fn();
    const close = jest.fn();
    const title = 'A title that wraps on small screens';
    const root = AppModal({
      visible: true,
      scrollable: true,
      title,
      description: 'A long explanation '.repeat(30),
      onRequestClose: close,
      children: React.createElement(Pressable, { onPress: confirm }, React.createElement(Text, null, 'Confirm')),
    });
    const nodes = elements(root);
    expect(nodes.some(node => node.type === AndroidKeyboardViewport)).toBe(platform === 'android');
    expect(nodes.find(node => node.type === KeyboardAvoidingView)?.props.behavior).toBe(behavior);
    const scroll = nodes.find(node => node.type === ScrollView)!;
    expect(scroll).toBeDefined();
    const content = elements(scroll);
    expect(content.some(node => node.type === Text && node.props.children === title)).toBe(true);
    content.find(node => node.type === Pressable)?.props.onPress?.();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    root.props.onRequestClose?.({} as never);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

it.each(['ios', 'android'] as const)('keeps the entire picker above the %s keyboard without a nested avoider', platform => {
  jest.replaceProperty(Platform, 'OS', platform);
  const choose = jest.fn();
  const cancel = jest.fn();
  const body = React.createElement(ScrollView, { keyboardShouldPersistTaps: 'handled' },
    React.createElement(Pressable, { onPress: choose }, React.createElement(Text, null, 'Select')));
  const footer = React.createElement(Pressable, { onPress: cancel }, React.createElement(Text, null, 'Cancel'));
  const root = AppModal({
    visible: true, presentation: 'sheet', sheetPreset: 'picker', avoidAndroidKeyboard: true,
    onRequestClose: cancel, children: React.createElement(React.Fragment, null, body, footer),
  });
  const nodes = elements(root);
  const avoider = nodes.find(node => node.type === (platform === 'ios' ? KeyboardAvoidingView : AndroidKeyboardViewport));
  expect(avoider).toBeDefined();
  const beneath = elements(avoider);
  expect(beneath.filter(node => node.type === KeyboardAvoidingView || node.type === AndroidKeyboardViewport)).toHaveLength(1);
  if (platform === 'ios') expect(avoider?.props.behavior).toBe('height');
  expect(beneath.find(node => node.type === ScrollView)?.props).toMatchObject({ keyboardShouldPersistTaps: 'handled' });
  expect(beneath.some(node => node.type === Pressable && node.props.onPress === choose)).toBe(true);
  expect(beneath.some(node => node.type === Pressable && node.props.children === footer.props.children)).toBe(true);
});

it('dispatches Android native back to an open inline picker before closing the parent Activity sheet', () => {
  const close = jest.fn();
  const native = AppModal({ visible: true, presentation: 'sheet', swipeToDismiss: true, onRequestClose: close });
  const scope = elements(native).find(node => node.type === SelectOverlayHost) as
    React.ReactElement<React.ComponentProps<typeof SelectOverlayHost>>;
  expect(scope.props.modal).toBe(true);
  const dismissMenu = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
  scope.props.backRef!.current = dismissMenu;
  native.props.onRequestClose();
  expect(dismissMenu).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  native.props.onRequestClose();
  expect(close).toHaveBeenCalledTimes(1);
});

it('keeps long content-sized input sheets capped within the adjusted Android keyboard viewport and safe area', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const close = jest.fn();
  const body = React.createElement(ScrollView, { style: bottomSheetContentScrollStyle, keyboardShouldPersistTaps: 'handled' },
    Array.from({ length: 80 }, (_, index) => React.createElement(Text, { key: index }, 'Long form row')));
  const modal = AppModal({ visible: true, presentation: 'sheet', contentSized: true, avoidAndroidKeyboard: true, swipeToDismiss: true,
    onRequestClose: close, children: body });
  const all = elements(modal);
  const viewport = all.find(node => node.type === AndroidKeyboardViewport)!;
  expect(viewport).toBeDefined();
  const inside = elements(viewport);
  const surface = inside.find(node => node.type === Animated.View)!;
  expect(StyleSheet.flatten(surface.props.style)).toMatchObject({ height: 'auto', maxHeight: '88%', flexShrink: 1 });
  const safe = inside.find(node => node.type === SafeAreaView)!;
  expect(safe.props.edges).toEqual(['right', 'bottom', 'left']);
  expect(inside.find(node => node.type === ScrollView)?.props.children).toEqual(body.props.children);
  modal.props.onRequestClose?.({} as never);
  expect(close).toHaveBeenCalledTimes(1);
});

it.each(['ios', 'android'] as const)('keeps the %s moving panel above the backdrop and enables its children only when ready', platform => {
  jest.replaceProperty(Platform, 'OS', platform);
  const measure = jest.fn();
  const show = jest.fn();
  const close = jest.fn();
  const translation = new Animated.Value(0);
  const opacity = new Animated.Value(0);
  const motion = { ready: false, closing: false, translation, opacity, onShow: show, measure,
    willAnimateClose: () => false, blocksInteraction: () => true };
  const render = (ready: boolean) => AppModal({ visible: true, presentation: 'sheet', sheetPreset: 'picker',
    avoidAndroidKeyboard: true, swipeToDismiss: true, onRequestClose: close, exitMotion: { ...motion, ready },
    children: React.createElement(ScrollView, { keyboardShouldPersistTaps: 'handled' }) });
  const modal = render(false);
  expect(modal.props).toMatchObject({ transparent: true, animationType: 'none', onShow: show });
  const nodes = elements(modal);
  const viewport = nodes.find(node => node.type === (platform === 'ios' ? KeyboardAvoidingView : AndroidKeyboardViewport));
  expect(viewport).toBeDefined();
  const panel = elements(viewport).find(node => node.type === Animated.View && node.props.onLayout === measure)!;
  expect(panel.props).toMatchObject({ pointerEvents: 'box-only', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
  expect(StyleSheet.flatten(panel.props.style)).toMatchObject({ opacity });
  const backdrop = elements(viewport).find(node => node.type === Animated.View && node !== panel);
  expect(StyleSheet.flatten(backdrop?.props.style)).toMatchObject({ opacity: 1 });
  const ready = elements(render(true)).find(node => node.type === Animated.View && node.props.onLayout === measure)!;
  expect(ready.props.pointerEvents).toBeUndefined();
  expect(ready.props.accessibilityElementsHidden).toBeUndefined();
  expect(ready.props.importantForAccessibility).toBeUndefined();
  modal.props.onRequestClose?.({} as never);
  expect(close).toHaveBeenCalledTimes(1);
});

it('dismisses an ordinary Android IME before a nested select, then before the parent sheet', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const close = jest.fn();
  const keyboard = jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
  const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  const focus = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
  const native = AppModal({ visible: true, presentation: 'sheet', keyboardBackFirst: true, onRequestClose: close });
  const scope = elements(native).find(node => node.type === SelectOverlayHost) as
    React.ReactElement<React.ComponentProps<typeof SelectOverlayHost>>;
  const dismissMenu = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
  scope.props.backRef!.current = dismissMenu;
  native.props.onRequestClose();
  expect(dismissKeyboard).toHaveBeenCalledTimes(1);
  expect(dismissMenu).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  keyboard.mockReturnValue(false);
  focus.mockReturnValue({} as never); // separate Modal native window may not report Activity IME metrics
  native.props.onRequestClose();
  expect(dismissKeyboard).toHaveBeenCalledTimes(2);
  expect(dismissMenu).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  focus.mockReturnValue(undefined);
  native.props.onRequestClose();
  expect(dismissMenu).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  native.props.onRequestClose();
  expect(close).toHaveBeenCalledTimes(1);
});

it.each(['android', 'ios'] as const)('does not delay sensitive %s close or change explicit dismissal for a visible IME', platform => {
  jest.replaceProperty(Platform, 'OS', platform);
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
  const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  const close = jest.fn();
  const native = AppModal({ visible: true, presentation: 'sheet', avoidAndroidKeyboard: true,
    keyboardBackFirst: false, onRequestClose: close });
  native.props.onRequestClose();
  expect(close).toHaveBeenCalledTimes(1);
  expect(dismissKeyboard).not.toHaveBeenCalled();
  const ordinary = AppModal({ visible: true, presentation: 'sheet', keyboardBackFirst: true, onRequestClose: close });
  elements(ordinary).find(node => node.type === Pressable)?.props.onPress?.();
  expect(close).toHaveBeenCalledTimes(2); // explicit backdrop close never becomes a keyboard Back
});

it('native Back dismisses the IME, then a nested Select, then one logical step; explicit backdrop still closes', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const keyboard = jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
  const focus = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
  const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  const close = jest.fn();
  const back = jest.fn();
  const native = AppModal({ visible: true, presentation: 'sheet', keyboardBackFirst: true,
    onRequestClose: close, onRequestBack: back });
  const scope = elements(native).find(node => node.type === SelectOverlayHost) as
    React.ReactElement<React.ComponentProps<typeof SelectOverlayHost>>;
  const menu = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
  scope.props.backRef!.current = menu;
  native.props.onRequestClose();
  expect(dismissKeyboard).toHaveBeenCalledTimes(1);
  expect(back).not.toHaveBeenCalled();
  keyboard.mockReturnValue(false);
  focus.mockReturnValue(undefined);
  native.props.onRequestClose();
  expect(menu).toHaveBeenCalledTimes(1);
  expect(back).not.toHaveBeenCalled();
  native.props.onRequestClose();
  expect(back).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  elements(native).find(node => node.type === Pressable)?.props.onPress?.();
  expect(close).toHaveBeenCalledTimes(1);
  expect(back).toHaveBeenCalledTimes(1);
  const disabled = AppModal({ visible: true, presentation: 'sheet', closeDisabled: true,
    onRequestClose: close, onRequestBack: back });
  disabled.props.onRequestClose();
  expect(back).toHaveBeenCalledTimes(1);
});
