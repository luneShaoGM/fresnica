import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaView } from 'react-native-safe-area-context';

import { Screen } from '../Screen';
import { createAppearanceTheme } from '../../../theme/appearanceTheme';

let mockTheme: ReturnType<typeof createAppearanceTheme> | undefined;

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual<typeof import('@ui/theme')>('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(mockTheme ?? actual.defaultTheme),
  };
});

describe('shared Screen safe area contract', () => {
  afterEach(() => {
    mockTheme = undefined;
  });

  it.each([false, true])('matches opt-in safe area to the surface without repainting the body (dark=%s)', dark => {
    mockTheme = createAppearanceTheme(dark);
    const defaults = Screen({ scrollable: false });
    const surface = Screen({ scrollable: false, safeAreaTone: 'surface', safeAreaEdges: ['top', 'right', 'left'] });
    expect(StyleSheet.flatten(defaults.props.style).backgroundColor).toBe(mockTheme.colors.background);
    expect(StyleSheet.flatten(surface.props.style).backgroundColor).toBe(mockTheme.colors.surface);
    expect(StyleSheet.flatten(surface.props.children.props.children.props.style).backgroundColor).toBe(mockTheme.colors.background);
    expect(surface.props.edges).toEqual(['top', 'right', 'left']);
  });

  it('keeps bottom inset by default for details and forms', () => {
    const root = Screen({ scrollable: false, children: React.createElement(React.Fragment) });
    expect(root.type).toBe(SafeAreaView);
    expect(root.props.edges).toEqual(['top', 'right', 'bottom', 'left']);
  });

  it('allows a tab root to delegate the bottom inset to its shared bar', () => {
    const root = Screen({
      scrollable: false,
      safeAreaEdges: ['top', 'right', 'left'],
      children: React.createElement(React.Fragment),
    });
    expect(root.type).toBe(SafeAreaView);
    expect(root.props.edges).toEqual(['top', 'right', 'left']);
  });
});

test('uses the existing window insets on the first tab frame without adding a second bottom inset', () => {
  mockTheme = createAppearanceTheme(false);
  const render = () => Screen({
    scrollable: false, safeAreaFromProvider: true, safeAreaTone: 'surface',
    safeAreaEdges: ['top', 'right', 'left'],
  });
  try {
    const initial = render();
    expect(initial.props.children(null).type).toBe(SafeAreaView);
    const insets = { top: 59, right: 2, bottom: 34, left: 3 };
    for (const root of [render(), render()]) {
      expect(root.type).toBe(SafeAreaInsetsContext.Consumer);
      const frame = root.props.children(insets);
      expect(StyleSheet.flatten(frame.props.style)).toMatchObject({
        paddingTop: 59, paddingRight: 2, paddingBottom: 0, paddingLeft: 3,
        backgroundColor: mockTheme.colors.surface,
      });
    }
  } finally {
    mockTheme = undefined;
  }
});
