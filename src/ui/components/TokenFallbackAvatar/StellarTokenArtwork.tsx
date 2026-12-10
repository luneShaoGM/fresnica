import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { useAppTheme } from '@ui/theme';

import { WalletAvatarFrame } from '../WalletAvatarFrame';
import { tokenAvatarSize } from './styles';

// The approved Stellar mark as used in the Interface Flow 1.1 design artwork.
// Keep the mark separate from the frame so there is no baked-in white tile.
const stellarLogoPath =
  'M2103.7,266.085,1808.771,413.514l-1424.2,711.73A815.412,815.412,0,0,1,489.895,603.3c73.575-125.778,179.364-230.514,306.887-303.835a862.609,862.609,0,0,1,842.653-8.568l168.812-84.39,25.184-12.608C1678.783,83.77,1496.119,17.739,1305.619,3.1A1053.3,1053.3,0,0,0,753.966,110.95C583.732,196.113,440.814,325.8,341,485.669a1002.469,1002.469,0,0,0-152.6,531.189q0,38.832,3.006,77.375a182.071,182.071,0,0,1-23.636,104.561,186.985,186.985,0,0,1-78.751,74.184L0,1317.511v207.722l262.082-131.059,84.873-42.5,83.63-41.789,1501.4-750.569L2100.7,475.027,2449.41,300.654V93.034ZM2449.41,508.572,515.873,1474.49l-168.71,84.492L0,1732.542v207.519l344.779-172.34,294.932-147.429L2065.36,907.549a832.228,832.228,0,0,1,7.25,109.4,820.369,820.369,0,0,1-112.531,413.755c-73.652,125.929-179.582,230.771-307.294,304.118a862.621,862.621,0,0,1-843.537,7.68l-10.363,5.389L615.876,1839.4c154.609,110.122,337.243,176.172,527.712,190.844a1053.177,1053.177,0,0,0,551.6-107.705c170.236-85.1,313.175-214.722,413.028-374.54a1002.454,1002.454,0,0,0,152.794-531.049c0-26.131-1.04-52.261-3.011-78.087a182.182,182.182,0,0,1,23.612-104.538,187.037,187.037,0,0,1,78.673-74.211l89.122-44.534Z';

export function StellarTokenArtwork({ small = false, size }: Readonly<{ small?: boolean; size?: number }>) {
  const { colors } = useAppTheme();
  const frameSize = tokenAvatarSize(small, size);
  const markSize = Math.round(frameSize * (small ? 1 : 0.7));
  return (
    <WalletAvatarFrame size={frameSize}>
      <Svg width={markSize} height={markSize} viewBox="0 0 2449.41 2033.372" accessible={false}>
        <Path d={stellarLogoPath} fill={colors.textPrimary} fillRule="evenodd" transform="translate(0 0.003)" />
      </Svg>
    </WalletAvatarFrame>
  );
}
