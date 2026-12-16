import React from 'react';
import { Text, View } from 'react-native';
import { defaultTheme } from '@ui/theme';

import { PrimaryTabHeader, primaryTabScreenProps } from '../PrimaryTabHeader';
import { createPrimaryTabStyles } from '../styles';

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual<typeof import('@ui/theme')>('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

it('uses the safe-area surface and the same minimum header geometry for each title', () => {
  expect(primaryTabScreenProps).toEqual({
    scrollable: false,
    contentInset: 'none',
    safeAreaEdges: ['top', 'right', 'left'],
    safeAreaTone: 'surface',
    safeAreaFromProvider: true,
  });
  const styles = createPrimaryTabStyles(defaultTheme);
  expect(styles.header).toMatchObject({
    minHeight: 56,
    paddingHorizontal: defaultTheme.spacing.md,
    backgroundColor: defaultTheme.colors.surface,
  });
  for (const title of ['Fresnica', 'Activity', 'dApps', 'Settings']) {
    const root = PrimaryTabHeader({ title });
    expect(root.props.style).toEqual(styles.header);
    expect(root.props.children[0].props.children[1]).toMatchObject({
      type: Text, props: { children: title, accessibilityRole: 'header', numberOfLines: 2 },
    });
  }
});

it('retains the optional brand and action slots without repositioning the heading', () => {
  const mark = React.createElement(View);
  const actions = React.createElement(View);
  const header = PrimaryTabHeader({ title: 'Fresnica', mark, children: actions });
  expect(header.props.children[0].props.children[0]).toBe(mark);
  expect(header.props.children[1].props.children).toBe(actions);
});
