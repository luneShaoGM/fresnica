import React from 'react';
import { Image, StyleSheet, View, type ImageProps, type ViewProps } from 'react-native';
import { defaultTheme, type AppTheme } from '@ui/theme';
import { createAppearanceTheme } from '@ui/theme/appearanceTheme';
import { TokenAssetIcon } from '../TokenAssetIcon';
import { TokenArtwork, TokenFallbackAvatar } from '../../../ui/components/TokenFallbackAvatar';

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
  return TokenArtwork(element.type === TokenFallbackAvatar ? TokenFallbackAvatar(element.props).props : element.props);
}

describe('shared asset icon presentation', () => {
  it.each([false, true])('gives native, remote and missing artwork the same visible frame (%s dark)', dark => {
    mockTheme = createAppearanceTheme(dark);
    mockIcon = undefined;
    const fallback = TokenAssetIcon({ asset: credit });
    expect(fallback.type).toBe(TokenFallbackAvatar);
    const native = TokenAssetIcon({ asset: xlm });
    expect(native.type).toBe(TokenArtwork);
    expect(native.props.source).toEqual(require('../../../ui/assets/token/xlmSquare.png'));
    mockIcon = remote;
    const loaded = TokenAssetIcon({ asset: credit });
    expect(loaded.type).toBe(TokenArtwork);
    expect(loaded.props.source).toEqual({ uri: remote });

    for (const asset of [native, loaded, fallback]) {
      const view = artwork(asset);
      expect(StyleSheet.flatten(view.props.style)).toMatchObject({
        width: 40, height: 40, borderRadius: 20, overflow: 'hidden', backgroundColor: mockTheme.colors.surface,
      });
      const [image, outline] = React.Children.toArray(view.props.children);
      if (!React.isValidElement<ImageProps>(image) || !React.isValidElement<ViewProps>(outline))
        throw new Error('missing-artwork-or-outline');
      expect(image.type).toBe(Image);
      expect(StyleSheet.flatten(image.props.style)).toEqual({ width: '100%', height: '100%' });
      expect(outline.type).toBe(View);
      expect(outline.props.pointerEvents).toBe('none');
      expect(StyleSheet.flatten(outline.props.style)).toMatchObject({
        position: 'absolute', borderRadius: 20, borderWidth: 1, borderColor: mockTheme.colors.border,
      });
    }
  });

  it.each([36, 64])('keeps a single outlined frame at the custom %s px diameter', size => {
    mockTheme = createAppearanceTheme(false);
    mockIcon = undefined;
    for (const asset of [xlm, credit]) {
      const view = artwork(TokenAssetIcon({ asset, size }));
      expect(StyleSheet.flatten(view.props.style)).toMatchObject({
        width: size, height: size, borderRadius: size / 2,
      });
      const [, outline] = React.Children.toArray(view.props.children);
      expect(React.isValidElement<ViewProps>(outline) && StyleSheet.flatten(outline.props.style)).toMatchObject({
        borderWidth: 1, borderRadius: size / 2, borderColor: mockTheme.colors.border,
      });
    }
  });

  it('retains per-surface size and image fit without shrinking the artwork', () => {
    mockTheme = defaultTheme;
    const small = artwork(TokenAssetIcon({ asset: xlm, small: true, size: 12 }));
    expect(StyleSheet.flatten(small.props.style)).toMatchObject({ width: 12, height: 12, borderRadius: 6 });
    const [, outline] = React.Children.toArray(small.props.children);
    expect(React.isValidElement<ViewProps>(outline) && StyleSheet.flatten(outline.props.style)).toMatchObject({
      borderWidth: StyleSheet.hairlineWidth, borderRadius: 6,
    });
    const pairIcon = TokenAssetIcon({ asset: xlm, size: 22, resizeMode: 'cover' });
    expect(pairIcon.props.resizeMode).toBe('cover');
    expect(StyleSheet.flatten(artwork(pairIcon).props.style)).toMatchObject({ width: 22, height: 22, borderRadius: 11 });
  });
});
