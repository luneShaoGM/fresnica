import React from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';

import type { DappCatalogEntry, DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import { AppIcon } from '@ui/components/AppIcon';
import { DappCatalogIcon } from './DappCatalogIcon';
import type { createDappListStyles } from './dappListStyles';

export function DappListRow({
  entry,
  styles,
  media,
  first = true,
  last = true,
  loadIcon = false,
  online = true,
  onLayout,
  onSelect,
  openLabel,
  trailingAction,
  accessibleIdentity = entry.title,
  disabled = false,
  saved = false,
  host,
  subtitle = entry.description,
  children,
}: Readonly<{
  entry: DappCatalogEntry;
  styles: ReturnType<typeof createDappListStyles>;
  media?: DappCatalogPort['publicMedia'];
  first?: boolean;
  last?: boolean;
  loadIcon?: boolean;
  online?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
  onSelect?: () => void;
  openLabel?: string;
  trailingAction?: Readonly<{ icon: 'ellipsis' | 'trash'; label: string; onPress: () => void }>;
  accessibleIdentity?: string;
  disabled?: boolean;
  saved?: boolean;
  host?: string;
  subtitle?: string;
  children?: React.ReactNode;
}>) {
  const rowStyle = [styles.appRow, first ? styles.appRowFirst : undefined, last ? styles.appRowLast : undefined];
  const content = (
    <>
      <DappCatalogIcon entry={entry} media={media} styles={styles.listIcon} loadWhenVisible={loadIcon} online={online} />
      <View style={styles.appIdentity}>
        <Text selectable={!onSelect} style={styles.appTitle}>{entry.title}</Text>
        {host ? <Text style={styles.appSubtitle}>{host}</Text> : null}
        {subtitle ? <Text selectable={!onSelect} numberOfLines={onSelect ? 2 : undefined} style={styles.appSubtitle}>{subtitle}</Text> : null}
      </View>
      {onSelect && !trailingAction ? <AppIcon name="chevronRight" size={18} color={styles.appSubtitle.color} /> : null}
    </>
  );
  // Management rows share the directory identity and chrome, but the site is not a launch target.
  if (!onSelect && children) return (
    <View style={[...rowStyle, styles.groupRow]} onLayout={onLayout}>
      <View style={styles.groupIdentity}>{content}</View>
      {children}
    </View>
  );
  if (onSelect && trailingAction) return (
    <View onLayout={onLayout} style={rowStyle}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${openLabel ?? 'Open'}: ${accessibleIdentity}`}
        accessibilityState={{ disabled }} disabled={disabled} onPress={onSelect} style={styles.appRowMain}>{content}</Pressable>
      {saved ? <AppIcon name="starFilled" size={16} color={styles.viewAllText.color} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={trailingAction.label}
        accessibilityState={{ disabled }} disabled={disabled} onPress={trailingAction.onPress} style={styles.headerIcon}>
        <AppIcon name={trailingAction.icon} size={20}
          color={trailingAction.icon === 'trash' ? styles.dangerGlyph.color : styles.appSubtitle.color} />
      </Pressable>
    </View>
  );
  return onSelect ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${openLabel ?? 'Open'}: ${accessibleIdentity}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onSelect}
      onLayout={onLayout}
      style={rowStyle}
    >
      {content}
    </Pressable>
  ) : (
    <View style={rowStyle}>{content}</View>
  );
}
