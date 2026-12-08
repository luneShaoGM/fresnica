import React from 'react';
import { View } from 'react-native';
import type { PreparedPathPaymentReview } from '@capabilities/path-payment/types';
import { AppIcon } from '@ui/components/AppIcon';
import { formatDisplayAmount } from '@ui/formatDisplayAmount';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { findReviewValueCollisions } from '@ui/components/ReviewDetails/ReviewDetails';
import { useThemedStyles } from '@ui/theme';
import { ReviewAssetSummary } from '../assets/ReviewAssetSummary';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { useLocalization } from '../../locale';
import { createSwapPreviewStyles } from './styles';

export function SwapAmountsSummary({
  review,
  active,
  quoted = false,
}: Readonly<{
  review: PreparedPathPaymentReview;
  active: boolean;
  quoted?: boolean;
}>) {
  const styles = useThemedStyles(createSwapPreviewStyles);
  const { t } = useLocalization();
  const { service, snapshot } = useTokenIconContext();
  const issuer = (asset: typeof review.sourceAsset) => (asset.kind === 'credit' ? asset.issuer : undefined);
  const collisions = findReviewValueCollisions([
    review.source,
    review.destination,
    issuer(review.sourceAsset),
    issuer(review.destinationAsset),
    ...review.path.map(issuer),
  ]);
  const sameCodeDifferentIssuer =
    review.sourceAsset.kind === 'credit' &&
    review.destinationAsset.kind === 'credit' &&
    review.sourceAsset.code.toUpperCase() === review.destinationAsset.code.toUpperCase() &&
    review.sourceAsset.issuer !== review.destinationAsset.issuer;
  const subtitles = cachedAssetSubtitles([review.sourceAsset, review.destinationAsset], asset =>
    snapshot.enabled ? service?.readDomain(asset) : undefined,
  );
  const staticIssuer = (asset: typeof review.sourceAsset): string | undefined => {
    if (asset.kind !== 'credit') return undefined;
    const summary = subtitles(asset).text;
    return summary === formatPublicAddress(asset.issuer) && collisions.has(asset.issuer)
      ? asset.issuer
      : summary;
  };
  return (
    <View style={styles.pairedSummary}>
      <ReviewAssetSummary
        layout={quoted ? 'centered' : 'compact-centered'}
        label={t(quoted ? 'swap.result.quotedPay' : 'swap.preview.sourceAmount')}
        asset={review.sourceAsset}
        amount={(quoted ? '−' : '') + formatDisplayAmount(review.quotedSourceAmount)}
        active={active}
        issuerDisplay={staticIssuer(review.sourceAsset)}
        forceFullIssuer={sameCodeDifferentIssuer || collisions.has(issuer(review.sourceAsset) ?? '')}
      />
      <View style={styles.switchRow}>
        <AppIcon name="chevronDown" />
      </View>
      <ReviewAssetSummary
        layout={quoted ? 'centered' : 'compact-centered'}
        label={t(quoted ? 'swap.result.quotedReceive' : 'swap.preview.destinationAmount')}
        asset={review.destinationAsset}
        amount={(quoted ? '+' : '') + formatDisplayAmount(review.quotedDestinationAmount)}
        active={active}
        issuerDisplay={staticIssuer(review.destinationAsset)}
        forceFullIssuer={sameCodeDifferentIssuer || collisions.has(issuer(review.destinationAsset) ?? '')}
      />
    </View>
  );
}
