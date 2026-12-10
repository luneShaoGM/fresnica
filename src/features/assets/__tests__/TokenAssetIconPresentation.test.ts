import React from 'react';
import { Image, StyleSheet, type ImageProps } from 'react-native';
import { defaultTheme, type AppTheme } from '@ui/theme';
import { createAppearanceTheme } from '@ui/theme/appearanceTheme';
import { TokenAssetIcon } from '../TokenAssetIcon';
import { WalletAvatarFrame } from '@ui/components/WalletAvatarFrame';
import { StellarTokenArtwork, TokenArtwork, TokenFallbackAvatar } from '../../../ui/components/TokenFallbackAvatar';

let mockTheme: AppTheme = defaultTheme;
let mockIcon: string | undefined;
jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useEffect: jest.fn(),
    useState: (initial: unknown) => [initial, jest.fn()],
  };
});
jest.mock('@ui/theme', () => ({
  ...jest.requireActual('@ui/theme'),
  useAppTheme: () => mockTheme,
  useThemedStyles: (factory: (theme: AppTheme) => unknown) => factory(mockTheme),
}));
jest.mock('../tokenIconContext', () => ({
  useTokenIconContext: () => ({
    service: { available: true, readIcon: () => mockIcon },
    snapshot: { enabled: true, revision: 0, retryRevision: 0 },
  }),
}));
jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

const xlm = { kind: 'native', code: 'XLM' } as const;
const credit = { kind: 'credit', code: 'USD', issuer: 'GISSUER' } as const;
const remote = 'data:image/png;base64,QUJD';

function artwork(element: React.JSX.Element) {
  const artwork = element.type === StellarTokenArtwork
    ? StellarTokenArtwork(element.props)
    : TokenArtwork(element.type === TokenFallbackAvatar ? TokenFallbackAvatar(element.props).props : element.props);
  expect(artwork.type).toBe(WalletAvatarFrame);
  return WalletAvatarFrame(artwork.props);
}

describe('shared asset icon presentation', () => {
  it.each([false, true])('gives native, remote and missing artwork the same visible frame (%s dark)', dark => {
    mockTheme = createAppearanceTheme(dark);
    mockIcon = undefined;
    const fallback = TokenAssetIcon({ asset: credit });
    expect(fallback.type).toBe(TokenFallbackAvatar);
    const native = TokenAssetIcon({ asset: xlm });
    expect(native.type).toBe(StellarTokenArtwork);
    mockIcon = remote;
    const loaded = TokenAssetIcon({ asset: credit });
    expect(loaded.type).toBe(TokenArtwork);
    expect(loaded.props.source).toEqual({ uri: remote });

    for (const asset of [native, loaded, fallback]) {
      const view = artwork(asset);
      const borderless = StyleSheet.flatten(view.props.style);
      expect(borderless).toMatchObject({
        width: 40, height: 40, borderRadius: 10, overflow: 'hidden', backgroundColor: dark ? mockTheme.colors.surfaceMuted : mockTheme.colors.background,
      });
      expect(borderless.borderWidth).toBeUndefined();
      const children = React.Children.toArray(view.props.children);
      expect(children).toHaveLength(1);
      if (asset === native) {
        expect(children[0]).toMatchObject({ type: Image, props: {
          source: require('../../../ui/assets/token/xlmAvatarMark.png'), resizeMode: 'contain', accessible: false,
          style: { width: 28, height: 28, tintColor: mockTheme.colors.textPrimary },
        } });
      } else {
        expect(children[0]).toMatchObject({ type: Image });
        expect(React.isValidElement<ImageProps>(children[0]) && StyleSheet.flatten(children[0].props.style))
          .toEqual({ width: '100%', height: '100%' });
      }
    }
  });

  it.each([36, 64])('keeps one shared frame at the custom %s dp size', size => {
    mockTheme = defaultTheme;
    mockIcon = undefined;
    for (const asset of [xlm, credit]) {
      const view = artwork(TokenAssetIcon({ asset, size }));
      const frame = StyleSheet.flatten(view.props.style);
      expect(frame).toMatchObject({ width: size, height: size, borderRadius: Math.min(size / 4, mockTheme.radii.lg) });
      expect(frame.borderWidth).toBeUndefined();
      expect(React.Children.count(view.props.children)).toBe(1);
    }
  });

  it('retains per-surface size and image fit without shrinking the artwork', () => {
    mockTheme = defaultTheme;
    const small = artwork(TokenAssetIcon({ asset: xlm, small: true, size: 12 }));
    expect(StyleSheet.flatten(small.props.style)).toMatchObject({ width: 12, height: 12, borderRadius: 3 });
    expect(React.Children.count(small.props.children)).toBe(1);
    expect(small.props.children).toMatchObject({ type: Image, props: { style: { width: 12, height: 12 } } });
    const pairIcon = TokenAssetIcon({ asset: xlm, size: 22 });
    expect(StyleSheet.flatten(artwork(pairIcon).props.style)).toMatchObject({ width: 22, height: 22, borderRadius: 5.5 });
    mockIcon = remote;
    const loadedPair = TokenAssetIcon({ asset: credit, size: 22, resizeMode: 'cover' });
    expect(loadedPair.props.resizeMode).toBe('cover');
  });
});
