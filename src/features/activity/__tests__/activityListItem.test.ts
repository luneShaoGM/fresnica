import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { defaultTheme } from '@ui/theme';
import { renderActivityAssetPair } from '../activityListItem';
import { createStyles } from '../styles';

it('restores the overlapping pair and centers the original footprint in the 40pt icon slot', () => {
  const view = renderActivityAssetPair(
    { kind: 'native', code: 'XLM' },
    { kind: 'credit', code: 'USD', issuer: 'GISSUER' },
    true,
    createStyles(defaultTheme),
  );
  expect(StyleSheet.flatten(view.props.style)).toMatchObject({ width: 40, height: 40 });
  const [first, second] = React.Children.toArray(view.props.children) as React.ReactElement<{
    style: StyleProp<ViewStyle>; children: React.ReactElement<{ size: number }>;
  }>[];
  expect(StyleSheet.flatten(first.props.style)).toMatchObject({
    width: 22, height: 22, borderRadius: 11, top: 4, left: 4,
    alignItems: 'center', justifyContent: 'center',
  });
  expect(StyleSheet.flatten(second.props.style)).toMatchObject({ width: 22, height: 22, bottom: 4, right: 4 });
  expect(first.props.children.props.size).toBe(22 - 2 * StyleSheet.hairlineWidth);
});
