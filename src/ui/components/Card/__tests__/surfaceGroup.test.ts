import React from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';
import { defaultTheme } from '@ui/theme';
import { createAppearanceTheme } from '@ui/theme/appearanceTheme';

import { Card } from '../Card';
import { surfaceGroupChrome } from '../surfaceGroupStyles';
import { SectionedList } from '../../SectionedList';

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual<typeof import('@ui/theme')>('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

it.each([false, true])('shares the original Settings stroke and rounding in ordinary groups (%s dark)', dark => {
  const theme = createAppearanceTheme(dark);
  const group = surfaceGroupChrome(theme);
  const width = StyleSheet.hairlineWidth;
  expect(group.card).toEqual({
    backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderWidth: width, borderRadius: 16,
  });
  expect(group.row).toMatchObject({
    backgroundColor: group.card.backgroundColor, borderColor: group.card.borderColor,
    borderLeftWidth: width, borderRightWidth: width, borderBottomWidth: width,
  });
  expect(group.first).toEqual({ borderTopWidth: width, borderTopLeftRadius: 16, borderTopRightRadius: 16 });
  expect(group.last).toEqual({ borderBottomLeftRadius: 16, borderBottomRightRadius: 16 });
});

it('lets Settings use the common card with no additional row inset', () => {
  const row = React.createElement(Text, null, 'Wallet');
  const group = Card({ inset: false, children: row, style: { marginBottom: 16 } });
  const ordinary = Card({ children: row });
  expect(group.type).toBe(View);
  expect(StyleSheet.flatten(group.props.style)).toEqual({ ...surfaceGroupChrome(defaultTheme).card, marginBottom: 16 });
  expect(StyleSheet.flatten(ordinary.props.style)).toMatchObject({ padding: defaultTheme.spacing.md });
  expect(React.Children.toArray(group.props.children)).toHaveLength(1);
});

it('keeps a virtualized contacts section and gives only boundary rows the outside corners', () => {
  const single = { title: 'A', data: ['Ada'] };
  const many = { title: 'B', data: ['Bai', 'Ben', 'Bo'] };
  const list = SectionedList({
    sections: [single, many], keyExtractor: item => item, renderItem: item => React.createElement(Text, null, item),
  });
  expect(list.type).toBe(SectionList);
  expect(list.props.sections).toEqual([single, many]);
  const cell = (section: typeof single, index: number) =>
    list.props.renderItem({ item: section.data[index], index, section });
  const chrome = surfaceGroupChrome(defaultTheme);
  expect(StyleSheet.flatten(cell(single, 0).props.style)).toEqual({ ...chrome.row, ...chrome.first, ...chrome.last });
  expect(StyleSheet.flatten(cell(many, 0).props.style)).toEqual({ ...chrome.row, ...chrome.first });
  expect(StyleSheet.flatten(cell(many, 1).props.style)).toEqual(chrome.row);
  expect(StyleSheet.flatten(cell(many, 2).props.style)).toEqual({ ...chrome.row, ...chrome.last });
  expect(cell(many, 1).props.children.props.children).toBe('Ben');
});
