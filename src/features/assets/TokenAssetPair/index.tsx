import React from 'react';
import { View } from 'react-native';

import { TokenAssetIcon } from '../TokenAssetIcon';
import { pairIconSize, styles } from './styles';

type IconAsset = React.ComponentProps<typeof TokenAssetIcon>['asset'];

export function TokenAssetPair({ first, second, active = true }: Readonly<{
  first: IconAsset;
  second: IconAsset;
  active?: boolean;
}>) {
  return (
    <View
      style={styles.pair}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.first}>
        <TokenAssetIcon asset={first} active={active} size={pairIconSize} resizeMode="cover" />
      </View>
      <View style={styles.second}>
        <TokenAssetIcon asset={second} active={active} size={pairIconSize} resizeMode="cover" />
      </View>
    </View>
  );
}
