import React from 'react';
import { createAvatar } from '@dicebear/core';
import * as identicon from '@dicebear/identicon';
import { defaultTheme } from '../../theme';
import { createAppearanceTheme } from '../../theme/appearanceTheme';
import { Image, StyleSheet } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AccountAvatarImage } from '../AccountAvatarImage';
import { accountIdenticon } from '../AccountAvatarImage/accountIdenticon';
import { WalletAvatarFrame } from '../WalletAvatarFrame';
import { TokenArtwork } from '../TokenFallbackAvatar';

let mockTheme = defaultTheme;

beforeEach(() => { mockTheme = defaultTheme; });

jest.mock('../../theme', () => {
  const actual = jest.requireActual('../../theme');
  return {
    ...actual,
    useAppTheme: () => mockTheme,
    useThemedStyles: (factory: (theme: unknown) => unknown) => factory(mockTheme),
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
  const xml = accountIdenticon(seed, defaultTheme.colors.background);
  const original = createAvatar(identicon, { seed, backgroundColor: ['transparent'], radius: 0 }).toString();
  const paths = (value: string) => [...value.matchAll(/<path\b[^>]*? d="([^"]+)"/g)].map(match => match[1]);
  expect(paths(xml!)).toEqual(paths(original));
  expect(xml).not.toContain('rx="2.5"');
  expect(xml).not.toContain('<rect fill=');
  expect(xml).toContain('viewBox="0 0 5 5"');
  expect(xml).toContain('<path');
  expect(xml).not.toContain('<metadata');
  expect(xml).not.toContain('shape-rendering');
  expect(accountIdenticon(seed, defaultTheme.colors.background)).toBe(xml);
  expect(accountIdenticon(seed.slice(0, -1) + 'B', defaultTheme.colors.background)).not.toBe(xml);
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
    expect(accountIdenticon(invalid, defaultTheme.colors.background)).toBeUndefined();
});

function relativeLuminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(index => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

it.each([undefined, { primary: defaultTheme.colors.primary, secondary: defaultTheme.colors.secondary }])(
  'keeps the same seeded geometry and all 19 foregrounds legible on actual light and dark frames (%j)',
  palette => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const lightFills = new Set<string>();
    const darkFills = new Set<string>();
    function render(seedValue: string, dark: boolean) {
      mockTheme = createAppearanceTheme(dark, palette);
      const avatar = AccountAvatarImage({ seed: seedValue });
      const frame = WalletAvatarFrame(avatar.props);
      const xml = avatar.props.children.props.xml as string;
      const paths = xml.match(/<path\b[^>]*>/g)!;
      const fills = new Set(paths.map(path => path.match(/fill="(#[0-9a-f]{6})"/i)![1]!));
      expect(fills.size).toBe(1);
      const [fill] = fills;
      const foreground = relativeLuminance(fill!);
      const background = relativeLuminance(StyleSheet.flatten(frame.props.style).backgroundColor as string);
      expect((Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05))
        .toBeGreaterThanOrEqual(4.5);
      (dark ? darkFills : lightFills).add(fill!);
      return paths.map(path => path.match(/ d="([^"]+)"/)![1]);
    }
    for (let i = 0; i < 128; i++) {
      const address = 'G' + 'A'.repeat(53) + alphabet[i >> 5] + alphabet[i % 32];
      expect(render(address, false)).toEqual(render(address, true));
    }
    expect(lightFills.size).toBe(19);
    expect(darkFills.size).toBe(19);
  },
);

it('reuses geometry but not stale ink when only the tile changes under the same status bar style', () => {
  const dark = createAppearanceTheme(true);
  function render(tile: string) {
    mockTheme = { ...dark, colors: { ...dark.colors, surfaceMuted: tile } };
    const avatar = AccountAvatarImage({ seed });
    const frame = WalletAvatarFrame(avatar.props);
    expect(StyleSheet.flatten(frame.props.style).backgroundColor).toBe(tile);
    return (avatar.props.children.props.xml as string).match(/<path[^>]*fill="(#[0-9a-f]{6})"/)![1]!;
  }
  const darkInk = render(dark.colors.surfaceMuted);
  const lightInk = render(defaultTheme.colors.surface);
  expect(lightInk).not.toBe(darkInk);
  expect(render(dark.colors.surfaceMuted)).toBe(darkInk);
});
