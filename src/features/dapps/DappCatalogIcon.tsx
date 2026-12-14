import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Image, Text, View, type ImageStyle, type ViewStyle, type TextStyle } from 'react-native';

import { SvgXml } from 'react-native-svg';

import { svgIconPrefix } from '@capabilities/dapp-catalog/validateDappSvg';
import type { DappCatalogEntry } from '@capabilities/dapp-catalog/catalog';
import type { DappPublicMediaPort, PublicDappIconState } from '@capabilities/dapp-catalog/dappPublicMedia';

type IconStyles = Readonly<{
  appIcon: ImageStyle & ViewStyle;
  appArtwork?: ImageStyle & ViewStyle;
  appInitials: TextStyle;
}>;
const DISABLED: PublicDappIconState = Object.freeze({ enabled: false, revision: 0 });
const idleSubscribe = () => () => {};
const idleSnapshot = () => DISABLED;

export function useDappIconState(media: DappPublicMediaPort | undefined): PublicDappIconState {
  return useSyncExternalStore(media?.subscribeIcons ?? idleSubscribe, media?.getIconState ?? idleSnapshot);
}

export function DappCatalogIcon({
  entry,
  media,
  styles,
  loadWhenVisible = false,
  online = true,
}: Readonly<{
  entry: DappCatalogEntry;
  media?: DappPublicMediaPort;
  styles: IconStyles;
  loadWhenVisible?: boolean;
  online?: boolean;
}>) {
  const state = useDappIconState(media);
  useEffect(() => {
    if (!loadWhenVisible || !media?.available || !state.enabled) return;
    const controller = new AbortController();
    media.loadIcon(entry, controller.signal, online).catch(() => undefined);
    return () => controller.abort();
  }, [entry, media, loadWhenVisible, state.enabled, online]);
  const [failed, setFailed] = useState<{ appId: string; uri: string }>();
  const candidate = state.enabled ? media?.readIcon(entry) : undefined;
  const uri = failed?.appId === entry.id && failed.uri === candidate ? undefined : candidate;
  const artwork = styles.appArtwork ?? styles.appIcon;
  if (uri?.startsWith(svgIconPrefix)) {
    return (
      <View style={artwork} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SvgXml
          xml={uri.slice(svgIconPrefix.length)}
          width="100%"
          height="100%"
          onError={() => setFailed({ appId: entry.id, uri })}
        />
      </View>
    );
  }
  if (uri?.startsWith('data:image/png;base64,') || uri?.startsWith('data:image/jpeg;base64,')) {
    return (
      <Image
        source={{ uri }}
        style={artwork}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onError={() => setFailed({ appId: entry.id, uri })}
      />
    );
  }
  return <DappInitialsIcon title={entry.title === entry.websiteUrl ? entry.title.replace(/^https:\/\//i, '') : entry.title} styles={styles} />;
}

export function DappInitialsIcon({
  title,
  styles,
}: Readonly<{ title: string; styles: IconStyles }>) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.appIcon}>
      <Text allowFontScaling={false} style={styles.appInitials}>{title.trim().slice(0, 2).toUpperCase()}</Text>
    </View>
  );
}
