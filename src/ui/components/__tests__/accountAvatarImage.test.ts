import React from 'react';
import { defaultTheme } from '../../theme';
import { Image, StyleSheet } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AccountAvatarImage } from '../AccountAvatarImage';
import { accountIdenticon } from '../AccountAvatarImage/accountIdenticon';
import { WalletAvatarFrame } from '../WalletAvatarFrame';
import { TokenArtwork } from '../TokenFallbackAvatar';

jest.mock('../../theme', () => {
  const actual = jest.requireActual('../../theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme),
  };
});

const seed = 'G' + 'A'.repeat(55);
const uri = 'data:image/png;base64,AAAA';

it.each([[16, 4], [32, 8], [40, 10], [68, 14]])('matches the token frame for photos, identicons and the no-address fallback at %i', (size, radius) => {
  const token = TokenArtwork({ size, source: { uri } });
  expect(token.type).toBe(WalletAvatarFrame);
  const tokenFrame = WalletAvatarFrame(token.props);
  for (const account of [AccountAvatarImage({ uri, size }), AccountAvatarImage({ seed, size }), AccountAvatarImage({ size })]) {
    expect(account.type).toBe(WalletAvatarFrame);
    const frame = WalletAvatarFrame(account.props);
    expect(frame.props.style).toEqual(tokenFrame.props.style);
    expect(StyleSheet.flatten(frame.props.style)).toMatchObject({ width: size, height: size, borderRadius: radius, overflow: 'hidden' });
    expect(StyleSheet.flatten(frame.props.style).backgroundColor).toBe(defaultTheme.colors.background);
    expect(React.Children.count(frame.props.children)).toBe(1);
    expect(React.Children.count(tokenFrame.props.children)).toBe(1);
    expect(frame.props).toMatchObject({
      accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants',
    });
  }
});

it('fills the rounded tile without shrinking the local or remote artwork and preserves image error handling', () => {
  const xml = accountIdenticon(seed);
  expect(xml).not.toContain('rx="2.5"');
  expect(xml).not.toContain('<rect fill=');
  expect(xml).toContain('viewBox="0 0 5 5"');
  expect(xml).toContain('<path');
  expect(xml).not.toContain('<metadata');
  expect(xml).not.toContain('shape-rendering');
  expect(accountIdenticon(seed)).toBe(xml);
  expect(accountIdenticon(seed.slice(0, -1) + 'B')).not.toBe(xml);
  for (const size of [32, 68]) {
    const local = AccountAvatarImage({ seed, size }).props.children;
    expect(local.type).toBe(SvgXml);
    expect(local.props).toMatchObject({ xml, width: size, height: size });
  }
  const onError = jest.fn();
  const photo = AccountAvatarImage({ seed, uri, onError }).props.children;
  expect(photo.type).toBe(Image);
  expect(photo.props).toMatchObject({ source: { uri }, onError, resizeMode: 'cover', style: { width: '100%', height: '100%' } });
  for (const invalid of ['G', 'S' + 'A'.repeat(55), 'https://example.com', seed.toLowerCase()])
    expect(accountIdenticon(invalid)).toBeUndefined();
});
