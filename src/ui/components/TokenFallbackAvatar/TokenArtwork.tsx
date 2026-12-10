import React from 'react';
import { Image, type ImageProps } from 'react-native';

import { WalletAvatarFrame } from '../WalletAvatarFrame';
import { fullAvatarImage } from '../WalletAvatarFrame/styles';
import { tokenAvatarSize } from './styles';

type Props = Pick<ImageProps, 'source' | 'onError' | 'resizeMode'> & Readonly<{
  small?: boolean;
  size?: number;
}>;

export function TokenArtwork({ source, onError, resizeMode = 'contain', small = false, size }: Props) {
  return (
    <WalletAvatarFrame size={tokenAvatarSize(small, size)}>
      <Image source={source} resizeMode={resizeMode} onError={onError} style={fullAvatarImage} />
    </WalletAvatarFrame>
  );
}
