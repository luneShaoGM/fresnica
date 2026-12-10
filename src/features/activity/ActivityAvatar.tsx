import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { useAppTheme } from '@ui/theme';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { WalletAvatarFrame } from '@ui/components/WalletAvatarFrame';
import { activityAvatarSize } from './styles';
export { AccountAvatar as ActivityAccountAvatar } from '../contacts/AccountAvatar';

export function ActivitySymbol({ document = false }: Readonly<{ document?: boolean }>) {
  const theme = useAppTheme();
  if (!document) return <AccountAvatarImage size={activityAvatarSize} />;
  return (
    <WalletAvatarFrame size={activityAvatarSize}>
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" accessible={false}>
        <Path
          d="M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6M9 16h6"
          stroke={theme.colors.textPrimary}
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      </Svg>
    </WalletAvatarFrame>
  );
}
