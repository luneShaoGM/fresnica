import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { TokenAssetIcon } from '../TokenAssetIcon';
import { TokenAssetPair } from '../TokenAssetPair';

const xlm = { kind: 'native', code: 'XLM' } as const;
const usd = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;

it.each([false, true])('keeps the Activity footprint and delegates each circle to the same artwork (%s)', reversed => {
  const first = reversed ? usd : xlm;
  const second = reversed ? xlm : usd;
  const view = TokenAssetPair({ first, second, active: false });
  expect(StyleSheet.flatten(view.props.style)).toMatchObject({ width: 40, height: 40 });
  expect(view.props).toMatchObject({
    accessible: false,
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  });
  const [upper, lower] = React.Children.toArray(view.props.children) as React.ReactElement<{
    style: StyleProp<ViewStyle>;
    children: React.ReactElement<React.ComponentProps<typeof TokenAssetIcon>>;
  }>[];
  const upperPosition = StyleSheet.flatten(upper.props.style)!;
  const lowerPosition = StyleSheet.flatten(lower.props.style)!;
  expect(upperPosition).toEqual({ position: 'absolute', top: 4, left: 4 });
  expect(lowerPosition).toEqual({ position: 'absolute', bottom: 4, right: 4 });
  for (const [badge, asset] of [[upper, first], [lower, second]] as const) {
    expect(badge.props.children.type).toBe(TokenAssetIcon);
    expect(badge.props.children.props).toMatchObject({
      asset, active: false, size: 22, resizeMode: 'cover',
    });
  }
});
