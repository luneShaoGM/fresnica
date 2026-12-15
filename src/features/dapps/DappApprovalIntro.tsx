import React from 'react';
import { Text, View } from 'react-native';

import type { DappCatalogEntry } from '@capabilities/dapp-catalog/catalog';
import type { DappPublicMediaPort } from '@capabilities/dapp-catalog/dappPublicMedia';
import { normalizeUntrustedDappUrl } from '@capabilities/dapp-interaction/externalDappUrl';
import { AppIcon } from '@ui/components/AppIcon';
import { useThemedStyles } from '@ui/theme';

import { DappCatalogIcon } from './DappCatalogIcon';
import { createDappApprovalStyles } from './dappApprovalStyles';

export function DappApprovalIntro({
  origin,
  url,
  entry,
  media,
  notice,
}: Readonly<{
  origin: string;
  url?: string;
  entry?: DappCatalogEntry;
  media?: DappPublicMediaPort;
  notice: string;
}>) {
  const styles = useThemedStyles(createDappApprovalStyles);
  let listed: DappCatalogEntry | undefined;
  let hostname = origin;
  try {
    hostname = new URL(origin).host;
    if (entry && normalizeUntrustedDappUrl(entry.websiteUrl).origin === origin) listed = entry;
  } catch {
    // A display identity never replaces the actual reviewed origin.
  }
  const showFullUrl = url && url !== origin && url !== `${origin}/`;
  return (
    <View style={styles.intro}>
      <View style={styles.identity}>
        <View style={styles.iconTile}>
          {listed ? (
            <DappCatalogIcon
              entry={listed}
              media={media}
              styles={{ appIcon: styles.artwork, appArtwork: styles.artwork, appInitials: styles.initials }}
              loadWhenVisible
              online={false}
            />
          ) : <AppIcon name="globe" color={styles.icon.color} size={24} />}
        </View>
        <Text style={styles.name}>{listed?.title || hostname}</Text>
        <Text selectable style={styles.url}>{showFullUrl ? origin : url ?? origin}</Text>
        {showFullUrl ? <Text selectable style={styles.url}>{url}</Text> : null}
      </View>
      <Text style={styles.notice}>{notice}</Text>
    </View>
  );
}
