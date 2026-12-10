import React from 'react';
import { Image } from 'react-native';
import { useAppTheme } from '@ui/theme';

import { WalletAvatarFrame } from '../WalletAvatarFrame';
import { tokenAvatarSize } from './styles';

// Sized from the same approved transparent XLM master as the Home monetary symbol.
const xlmAvatarMark = require('../../assets/token/xlmAvatarMark.png');

export function StellarTokenArtwork({ small = false, size }: Readonly<{ small?: boolean; size?: number }>) {
  const { colors } = useAppTheme();
  const frameSize = tokenAvatarSize(small, size);
  const markSize = Math.round(frameSize * (small ? 1 : 0.7));
  const markStyle = { width: markSize, height: markSize, tintColor: colors.textPrimary };
  return (
    <WalletAvatarFrame size={frameSize}>
      <Image accessible={false} source={xlmAvatarMark} resizeMode="contain" style={markStyle} />
    </WalletAvatarFrame>
  );
}
