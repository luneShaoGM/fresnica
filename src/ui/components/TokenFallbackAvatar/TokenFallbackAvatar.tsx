import React from 'react';

import { TokenArtwork } from './TokenArtwork';

// Missing, rejected and unavailable external Token images all use the same
// approved ImageUnknownTrustLineLight artwork, independent of app theme.
export function TokenFallbackAvatar({ small = false, size }: Readonly<{ small?: boolean; size?: number }>) {
  return <TokenArtwork small={small} size={size} source={require('./assets/unknownTokenLight.png')} />;
}
