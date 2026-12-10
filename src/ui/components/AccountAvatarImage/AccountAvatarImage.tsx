import React from 'react';
import { Image } from 'react-native';
import Svg, { Circle, Path, SvgXml } from 'react-native-svg';

import { useAppTheme } from '@ui/theme';
import { WalletAvatarFrame } from '../WalletAvatarFrame';
import { fullAvatarImage, walletAvatarBackground } from '../WalletAvatarFrame/styles';
import { accountIdenticon } from './accountIdenticon';

export function AccountAvatarImage({
  uri,
  seed,
  size = 40,
  onError,
}: Readonly<{ uri?: string; seed?: string; size?: number; onError?: () => void }>) {
  const theme = useAppTheme();
  const xml = !uri && seed ? accountIdenticon(seed, walletAvatarBackground(theme)) : undefined;
  return (
    <WalletAvatarFrame size={size}>
      {uri ? (
        <Image source={{ uri }} resizeMode="cover" onError={onError} style={fullAvatarImage} />
      ) : xml ? (
        <SvgXml xml={xml} width={size} height={size} accessible={false} />
      ) : (
        <Svg width={size / 2} height={size / 2} viewBox="0 0 24 24" fill="none" accessible={false}>
          <Circle cx={12} cy={8} r={3.5} stroke={theme.colors.textPrimary} strokeWidth={1.6} />
          <Path d="M5 21v-2a7 7 0 0 1 14 0v2" stroke={theme.colors.textPrimary} strokeWidth={1.6} strokeLinecap="round" />
        </Svg>
      )}
    </WalletAvatarFrame>
  );
}
