import React from 'react';
import { AccessibilityInfo, AppState, BackHandler, View, type AppStateStatus } from 'react-native';

import { createSelectRouteSignal, SelectOverlayHost, SelectPopup } from '../SelectOverlay';

type PopupProps = React.ComponentProps<typeof SelectPopup>;
type Host = { present(value: PopupProps & { id: object }): void; remove(id: object): void };
const mockRoute = createSelectRouteSignal();
let mockNearest: Host;
let mockEntry: unknown;
let mockIndex = 0;
let mockRefs: { current: unknown }[] = [];
const mockCleanup: (() => void)[] = [];
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useMemo: (fn: () => unknown) => fn(),
  useCallback: (fn: unknown) => fn,
  useEffect: jest.fn(),
  useContext: (context: unknown) => context === jest.requireActual('../SelectOverlay').SelectRouteSignal ? mockRoute : mockNearest,
  useRef: (initial: unknown) => {
    const i = mockIndex++;
    return mockRefs[i] ?? (mockRefs[i] = { current: initial });
  },
  useState: () => [mockEntry, (entry: unknown) => { mockEntry = entry; }],
  useLayoutEffect: (effect: () => (() => void) | undefined) => {
    const remove = effect();
    if (remove) mockCleanup.push(remove);
  },
}));

jest.mock('@ui/theme', () => ({
  useThemedStyles: () => ({}),
}));
jest.mock('../../../../locale', () => ({
  useLocalization: () => ({ t: (key: string) => key }),
}));

beforeEach(() => {
  mockEntry = undefined;
  mockRefs = [];
  AppState.currentState = 'active';
});
afterEach(() => {
  mockCleanup.splice(0).forEach(clean => clean());
  jest.restoreAllMocks();
});

it.each(['native-back', 'hardware-back', 'route', 'background', 'inactive', 'sheet-closing'] as const)(
  'isolates the form from floating choices and retires selection on %s', reason => {
    const modal = reason === 'native-back' || reason === 'sheet-closing';
    const nativeBack = { current: undefined } as { current: (() => boolean) | undefined };
    const ordinaryBack = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove: jest.fn() });
    let lifecycle!: (s: AppStateStatus) => void;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
      lifecycle = fn;
      return { remove: jest.fn() };
    });
    const existingPage = React.createElement(View);
    const draw = (enabled = true) => {
      mockCleanup.splice(0).forEach(clean => clean());
      mockIndex = 0;
      const root = SelectOverlayHost({ children: existingPage, modal, enabled, backRef: nativeBack });
      mockNearest = root.props.value;
      const [body, popup] = React.Children.toArray(root.props.children.props.children) as
        [React.ReactElement<React.ComponentProps<typeof View>>, React.ReactElement?];
      expect(body.props.children).toBe(existingPage);
      return { body, popup };
    };
    const closed = draw();
    expect(closed.popup).toBeUndefined();
    const dismiss = jest.fn();
    const item = React.createElement(View);
    const owner = {};
    mockNearest.present({ id: owner, anchor: { current: null }, preferredOption: { current: null },
      compact: false, desiredHeight: 100, dismiss, children: item });
    const opened = draw();
    expect(opened.popup).toBeDefined();
    expect(opened.body.props).toMatchObject({ pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
    expect(ordinaryBack.mock.calls.length > 0).toBe(!modal);
    if (reason === 'native-back') {
      expect(nativeBack.current?.()).toBe(true);
      expect(nativeBack.current?.()).toBe(false);
    } else if (reason === 'hardware-back') {
      expect(ordinaryBack.mock.calls[0][0]).toBe('hardwareBackPress');
      const handler = ordinaryBack.mock.calls[0][1];
      expect(handler({ type: 'hardwareBackPress', timeStamp: 1 })).toBe(true);
      expect(handler({ type: 'hardwareBackPress', timeStamp: 1 })).toBe(false);
    } else if (reason === 'route') mockRoute.dismiss();
    else if (reason === 'background' || reason === 'inactive') lifecycle(reason);
    else draw(false);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(draw().body.props).toMatchObject({ pointerEvents: 'auto', accessibilityElementsHidden: false });
    expect(mockEntry).toBeUndefined();
  },
);

it('publishes in the enclosing surface rather than inserting native content at the trigger', () => {
  mockIndex = 0;
  const present = jest.fn();
  const remove = jest.fn();
  mockNearest = { present, remove };
  const item = React.createElement(View);
  expect(SelectPopup({ anchor: { current: null }, preferredOption: { current: null },
    dismiss: jest.fn(), compact: true, desiredHeight: 70, children: item })).toBeNull();
  const owner = present.mock.calls[0][0].id;
  expect(present.mock.calls[0][0].children).toBe(item);
  mockCleanup.splice(0).forEach(clean => clean());
  expect(remove).toHaveBeenCalledWith(owner);
});

it('focuses the selected option once and restores the trigger after a modal accessibility escape', () => {
  const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
  jest.spyOn(global, 'requestAnimationFrame').mockImplementation(callback => { callback(0); return 1; });
  mockIndex = 0;
  const page = React.createElement(View);
  const host = SelectOverlayHost({ children: page, modal: true });
  const anchor = {} as React.ComponentRef<typeof View>;
  const choice = {} as React.ComponentRef<typeof View>;
  const dismiss = jest.fn();
  host.props.value.present({ id: {}, anchor: { current: anchor }, preferredOption: { current: choice },
    compact: false, desiredHeight: 100, dismiss, children: page });
  mockIndex = 0;
  const opened = SelectOverlayHost({ children: page, modal: true });
  const floating = opened.props.children.props.children[1];
  // Supply the measured popup position and native refs to the floating view, not the host.
  mockEntry = { left: 8, width: 240, top: 56, maxHeight: 180 };
  const popup = floating.type(floating.props);
  expect(popup.props.accessibilityViewIsModal).toBe(true);
  const [outside, menu] = popup.props.children;
  outside.props.ref.current = {};
  menu.props.onLayout();
  menu.props.onLayout();
  expect(focus).toHaveBeenCalledTimes(1);
  expect(focus).toHaveBeenCalledWith(choice, 'focus');
  popup.props.onAccessibilityEscape();
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(focus).toHaveBeenLastCalledWith(anchor, 'focus');
});
