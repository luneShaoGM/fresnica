import { renderBottomSheetFrame } from '@ui/components/BottomSheet/__tests__/renderBottomSheetFrame';
import React from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppModal } from '../../AppModal';
import { defaultTheme } from '../../../theme';
import { createAppearanceTheme } from '../../../theme/appearanceTheme';
import { createStyles, bottomSheetContentScrollStyle } from '../styles';

let mockLocale = 'en';
jest.mock('../../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../../locale/localization').createLocalization(mockLocale),
}));

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});

type NodeProps = {
  children?: React.ReactNode;
  style?: React.ComponentProps<typeof View>['style'];
  visible?: boolean;
  avoidAndroidKeyboard?: boolean;
  dragDismissLabel?: string;
  swipeHeader?: React.ReactNode;
  onRequestClose?: () => void;
  onPress?: () => void;
};

function find(root: React.ReactNode, target: React.ElementType): React.ReactElement<NodeProps> | undefined {
  if (!React.isValidElement<NodeProps>(root)) return undefined;
  if (root.type === target) return root;
  for (const child of React.Children.toArray(root.props.children)) {
    const match = find(child, target);
    if (match) return match;
  }
  return undefined;
}

describe('shared BottomSheet dismissal', () => {
  it('uses the swipe-enabled shared sheet and keeps all close paths on the caller callback', () => {
    const onClose = jest.fn();
    const child = React.createElement(View, { testID: 'existing-content' });
    const swipeHeader = React.createElement(View, { testID: 'sheet-title' });
    const root = renderBottomSheetFrame({ visible: true, onClose, closeLabel: 'Cancel', swipeHeader, children: child });

    const modal = find(root, AppModal);
    expect(modal).toBeDefined();
    expect(modal?.props).toMatchObject({
      visible: true,
      presentation: 'sheet',
      avoidAndroidKeyboard: false,
      animationType: 'none',
      swipeToDismiss: true,
      swipeHeader,
      onRequestClose: onClose,
      closeLabel: 'Cancel',
      sheetBackground: 'background',
    });
    expect(modal?.props.dragDismissLabel).toBe('Drag down to close');
    expect(find(modal, View)?.props.children).toBe(child);

    modal?.props.onRequestClose?.();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('passes Android keyboard avoidance to AppModal without wrapping or replacing caller content', () => {
    const onClose = jest.fn();
    const child = React.createElement(View, { testID: 'input-sheet-content' });
    const root = renderBottomSheetFrame({ visible: true, avoidAndroidKeyboard: true, onClose, children: child });
    const modal = find(root, AppModal);
    expect(modal?.props.avoidAndroidKeyboard).toBe(true);
    expect(modal?.props.onRequestClose).toBe(onClose);
    expect(find(modal, View)?.props.children).toBe(child);
  });

  it.each([
    ['en', 'Drag down to close'],
    ['zh', '向下拖动关闭弹窗'],
    ['zh-TW', '向下拖動關閉彈窗'],
  ])('localizes the generic drag-dismiss label in %s', (locale, expected) => {
    mockLocale = locale;
    const modal = find(renderBottomSheetFrame({ visible: true, onClose: jest.fn() }), AppModal);
    expect(modal?.props.dragDismissLabel).toBe(expected);
    mockLocale = 'en';
  });

  it('uses the localized close label for both the visible header and modal backdrop', () => {
    mockLocale = 'zh';
    try {
      const root = renderBottomSheetFrame({ visible: true, title: '资产选项', onClose: jest.fn() });
      const modal = find(root, AppModal);
      expect(modal?.props).toMatchObject({ closeLabel: '关闭' });
      expect(find(modal?.props.swipeHeader, Pressable)?.props).toMatchObject({ accessibilityLabel: '关闭' });
    } finally {
      mockLocale = 'en';
    }
  });

  it('matches the legacy panel background on both appearance themes', () => {
    for (const dark of [false, true]) {
      const theme = createAppearanceTheme(dark);
      expect(StyleSheet.flatten(createStyles(theme).panel)?.backgroundColor).toBe(theme.colors.background);
    }
    expect(createAppearanceTheme(true).colors.surface).not.toBe(createAppearanceTheme(true).colors.background);
  });

  it('does not present hidden sheets and preserves a bounded scrolling body', () => {
    const root = renderBottomSheetFrame({
      visible: false,
      onClose: jest.fn(),
      children: React.createElement(View),
    });
    const modal = find(root, AppModal);
    expect(modal?.props.visible).toBe(false);
    expect(StyleSheet.flatten(find(modal, View)?.props.style)).toMatchObject({
      flex: 1,
      paddingTop: defaultTheme.spacing.md,
      paddingBottom: defaultTheme.spacing.lg,
    });
  });
});

it('ordinary pickers expose only the shared Close, outside their scrolling body', () => {
  const onClose = jest.fn();
  const body = React.createElement(View, { testID: 'scrolling-picker-body' });
  const root = renderBottomSheetFrame({ visible: true, variant: 'picker', title: 'Recipient',
    closeLabel: 'Close picker', avoidAndroidKeyboard: true, onClose, children: body });
  expect(find(root, KeyboardAvoidingView)).toBeUndefined();
  expect(find(root.props.children, Pressable)).toBeUndefined();
  expect(find(root.props.children, View)?.props.children).toBe(body);
  expect(find(root.props.swipeHeader, Pressable)?.props).toMatchObject({ accessibilityLabel: 'Close picker', onPress: onClose });
  expect(root.props.avoidAndroidKeyboard).toBe(true);
});

it('retains an explicit Done action for a settings picker', () => {
  const onClose = jest.fn();
  const root = renderBottomSheetFrame({ visible: true, variant: 'picker', title: 'Settings', pickerFooterLabel: 'Done', onClose });
  const footer = find(root.props.children, Pressable);
  expect(find(root.props.swipeHeader, Pressable)?.props).toMatchObject({ accessibilityLabel: 'Close', onPress: onClose });
  expect(find(footer, Text)?.props.children).toBe('Done');
  footer?.props.onPress?.();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('separates the left Back step from right Close and gives native Back the same step action', () => {
  const onBack = jest.fn();
  const onClose = jest.fn();
  const root = renderBottomSheetFrame({ visible: true, title: 'Manage nodes', onClose,
    backAction: { label: 'Back', onPress: onBack } });
  const header = root.props.swipeHeader as React.ReactElement<React.ComponentProps<typeof View>>;
  const [leading, title, trailing] = React.Children.toArray(header.props.children);
  expect(leading).toMatchObject({ type: Pressable, props: { accessibilityLabel: 'Back' } });
  expect(title).toMatchObject({ props: { children: 'Manage nodes' } });
  expect(find(trailing, Pressable)?.props).toMatchObject({ accessibilityLabel: 'Close', onPress: onClose });
  find(leading, Pressable)?.props.onPress?.();
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  root.props.onRequestBack?.();
  expect(onBack).toHaveBeenCalledTimes(2);
  root.props.onRequestClose();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onBack).toHaveBeenCalledTimes(2);
});

it('keeps a sensitive inner-step dismissal as a single leading Back, not a new full-close action', () => {
  const cancel = jest.fn();
  const root = renderBottomSheetFrame({ visible: true, title: 'Verify', closeLabel: 'Back to review', dismissAsBack: true, onClose: cancel });
  const header = root.props.swipeHeader as React.ReactElement<React.ComponentProps<typeof View>>;
  const [leading, , trailing] = React.Children.toArray(header.props.children);
  expect(find(leading, Pressable)?.props).toMatchObject({ accessibilityLabel: 'Back to review', onPress: cancel });
  expect(find(trailing, Pressable)).toBeUndefined();
  expect(root.props.onRequestBack).toBeUndefined();
  root.props.onRequestClose();
  expect(cancel).toHaveBeenCalledTimes(1);
});

it('does not let a disabled step Back fall through to full-sheet dismissal', () => {
  const onBack = jest.fn();
  const onClose = jest.fn();
  const root = renderBottomSheetFrame({ visible: true, title: 'Management', onClose,
    backAction: { label: 'Back', onPress: onBack, disabled: true } });
  expect(find(root.props.swipeHeader, Pressable)?.props).toMatchObject({ disabled: true, accessibilityLabel: 'Back' });
  root.props.onRequestBack?.();
  expect(onBack).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

it.each([2, 80])('uses the compact body geometry for a %i-row content sheet without losing scrolling or keyboard avoidance', length => {
  const body = React.createElement(ScrollView, { style: bottomSheetContentScrollStyle, keyboardShouldPersistTaps: 'handled' },
    Array.from({ length }, (_, index) => React.createElement(Text, { key: index }, 'Row ' + index)));
  const sheet = renderBottomSheetFrame({ visible: true, variant: 'content', avoidAndroidKeyboard: true, onClose: jest.fn(), children: body });
  const modal = find(sheet, AppModal);
  expect(modal?.props).toMatchObject({ contentSized: true, sheetPreset: 'standard', avoidAndroidKeyboard: true });
  const panel = find(modal, View);
  expect(StyleSheet.flatten(panel?.props.style)).toMatchObject({ flexShrink: 1 });
  const compactPanel = StyleSheet.flatten(panel?.props.style);
  expect(compactPanel?.flex).toBeUndefined();
  // Body callers own one content inset; the shared compact panel adds none.
  expect(compactPanel?.padding).toBeUndefined();
  expect(compactPanel?.paddingTop).toBeUndefined();
  expect(compactPanel?.paddingBottom).toBeUndefined();
  const content = find(panel, ScrollView);
  expect(StyleSheet.flatten(content?.props.style)).toEqual({ flexGrow: 0, flexShrink: 1, minHeight: 0 });
  expect(React.Children.count(content?.props.children)).toBe(length);
});

it('routes an ordinary caller-supplied Cancel through the same close owner and preserves sensitive Back semantics', () => {
  const close = jest.fn();
  const body = jest.fn(dismiss => React.createElement(Pressable, { onPress: dismiss }));
  const frame = renderBottomSheetFrame({ visible: true, title: 'Action', animateUserClose: true, avoidAndroidKeyboard: true, onClose: close, renderBody: body });
  expect(frame.props.keyboardBackFirst).toBe(true);
  expect(body).toHaveBeenCalledWith(frame.props.onRequestClose);
  expect(find(frame.props.swipeHeader, Pressable)?.props.onPress).toBe(frame.props.onRequestClose);
  expect(find(frame.props.children, Pressable)?.props.onPress).toBe(frame.props.onRequestClose);
  const nonInput = renderBottomSheetFrame({ visible: true, animateUserClose: true, onClose: close });
  expect(nonInput.props.keyboardBackFirst).toBe(false);
  const sensitive = renderBottomSheetFrame({ visible: true, avoidAndroidKeyboard: true, onClose: close });
  expect(sensitive.props.keyboardBackFirst).toBe(false);
});
