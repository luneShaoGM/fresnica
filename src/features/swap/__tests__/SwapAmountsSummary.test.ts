import React from 'react';
import { Pressable, Text } from 'react-native';

import type { PreparedPathPaymentReview } from '@capabilities/path-payment/types';
import { ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { ReviewAssetSummary } from '../../assets/ReviewAssetSummary';
import { TokenAssetIcon } from '../../assets/TokenAssetIcon';
import { SwapAmountsSummary } from '../SwapAmountsSummary';

const mockReadDomain = jest.fn<string | undefined, [{ issuer: string }]>();
let mockMetadataEnabled = true;

jest.mock('../../assets/tokenIconContext', () => ({
  useTokenIconContext: () => ({ service: { readDomain: mockReadDomain }, snapshot: { enabled: mockMetadataEnabled } }),
}));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});

const credit = (issuer: string) => ({ kind: 'credit' as const, code: 'USD', issuer });
const first = credit('GABC' + 'A'.repeat(48) + 'CDEF');
const collision = credit('GABC' + 'B'.repeat(48) + 'CDEF');
const other = credit('GXYZ' + 'C'.repeat(48) + 'ZYXW');
const fixture = (destinationAsset = other) => ({
  source: 'GSOURCE',
  destination: 'GSOURCE',
  sourceAsset: first,
  destinationAsset,
  quotedSourceAmount: '5.0000000',
  quotedDestinationAmount: '10.0000000',
  path: [],
}) as unknown as PreparedPathPaymentReview;

function find<P>(node: React.ReactNode, kind: unknown): React.ReactElement<P>[] {
  if (!React.isValidElement<{ children?: React.ReactNode }>(node)) return [];
  return [
    ...(node.type === kind ? [node as React.ReactElement<P>] : []),
    ...React.Children.toArray(node.props.children).flatMap(child => find<P>(child, kind)),
  ];
}
type AssetProps = React.ComponentProps<typeof ReviewAssetSummary>;
const summaries = (review: PreparedPathPaymentReview, quoted?: boolean) =>
  find<AssetProps>(SwapAmountsSummary({ review, active: false, quoted }), ReviewAssetSummary).map(x => x.props);

beforeEach(() => {
  mockReadDomain.mockReset();
  mockMetadataEnabled = true;
});

it('shows a cached domain before the short issuer without making either summary expandable', () => {
  mockReadDomain.mockImplementation(asset => asset.issuer === first.issuer ? 'issuer.example' : undefined);
  const assets = summaries(fixture({ ...other, code: 'EUR' }));
  expect(assets.map(asset => asset.issuerDisplay)).toEqual(['issuer.example', 'GXYZ...ZYXW']);
  for (const asset of assets) {
    expect(asset.layout).toBe('compact-centered');
    const summary = ReviewAssetSummary(asset);
    expect(find(summary, ReviewPublicValue)).toHaveLength(0);
    expect(find(summary, Pressable)).toHaveLength(0);
    expect(find<React.ComponentProps<typeof TokenAssetIcon>>(summary, TokenAssetIcon)[0].props.size).toBe(30);
    expect(find<React.ComponentProps<typeof Text>>(summary, Text))
      .toContainEqual(expect.objectContaining({ props: expect.objectContaining({
        children: asset.issuerDisplay, selectable: true,
        accessibilityLabel: expect.stringContaining(asset.asset.kind === 'credit' ? asset.asset.issuer : ''),
      }) }));
  }
});

it('shows full same-code issuers even when different cached domains are available', () => {
  mockReadDomain.mockImplementation(asset => asset.issuer === first.issuer ? 'first.example' : 'second.example');
  const assets = summaries(fixture());
  expect(assets.map(asset => asset.issuerDisplay)).toEqual(['first.example', 'second.example']);
  expect(assets.every(asset => asset.forceFullIssuer)).toBe(true);
  for (const asset of assets) {
    if (asset.asset.kind !== 'credit') throw new Error('Expected issued asset');
    const issuer = asset.asset.issuer;
    const summary = ReviewAssetSummary(asset);
    const texts = find<React.ComponentProps<typeof Text>>(summary, Text);
    expect(texts.some(node => node.props.children === issuer)).toBe(true);
    expect(find(summary, Pressable)).toHaveLength(0);
  }
});

it('prints full issuers if abbreviated identities collide and cached metadata is disabled', () => {
  mockMetadataEnabled = false;
  expect(summaries(fixture(collision)).map(asset => asset.issuerDisplay)).toEqual([first.issuer, collision.issuer]);
  expect(mockReadDomain).not.toHaveBeenCalled();
});

it('shows signed quote amounts and keeps distinct issuer identities in the result', () => {
  const assets = summaries(fixture(collision), true);
  expect(assets.map(asset => asset.layout)).toEqual(['centered', 'centered']);
  expect(assets.map(asset => asset.issuerDisplay)).toEqual([first.issuer, collision.issuer]);
  expect(assets.map(asset => asset.amount)).toEqual(['−5', '+10']);
  expect(assets.every(asset => asset.forceFullIssuer)).toBe(true);
});
