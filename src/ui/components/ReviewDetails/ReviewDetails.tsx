import React, { useState } from 'react';
import { Pressable, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { useLocalization } from '../../../locale';
import { formatPublicAddress } from '../../formatPublicAddress';
import { useAppTheme, useThemedStyles } from '../../theme';
import { SmallChevron } from '../SmallIcons';
import { createStyles } from './styles';

// This projection is for presentation only. Never use it for identity matching.
export function compactReviewValue(value: string): string {
  const tokens = /\b(?:[GC][A-Z2-7]{55}|M[A-Z2-7]{68}|[0-9a-fA-F]{64}(?:[0-9a-fA-F]{8})?)\b/g;
  const identities = new Map<string, string>();
  const collisions = new Set<string>();
  for (const match of value.matchAll(tokens)) {
    const full = match[0];
    const short = formatPublicAddress(full, 6);
    const previous = identities.get(short);
    if (previous !== undefined && previous !== full) collisions.add(short);
    identities.set(short, full);
  }
  return value.replace(tokens, full => {
    const short = formatPublicAddress(full, 6);
    return collisions.has(short) ? full : short;
  });
}

export function reviewNetworkLabel(networkId: string): string {
  if (networkId === 'stellar-mainnet') return 'Mainnet';
  if (networkId === 'stellar-testnet') return 'Testnet';
  return networkId;
}

export function ReviewPublicValue({
  value,
  style,
  inRow = false,
  forceFull = false,
}: Readonly<{
  value: string;
  style?: StyleProp<TextStyle>;
  inRow?: boolean;
  forceFull?: boolean;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const summary = forceFull ? value : compactReviewValue(value);
  if (summary === value)
    return (
      <Text selectable style={style}>
        {value}
      </Text>
    );
  return (
    <View style={[styles.value, inRow ? styles.rowValue : undefined]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value}
        accessibilityHint={t(expanded ? 'review.hideValue' : 'review.showValue')}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(previous => !previous)}
        style={styles.toggle}
      >
        <Text style={[style, styles.preview]}>{summary}</Text>
        <SmallChevron color={theme.colors.textSecondary} up={expanded} />
      </Pressable>
      {expanded ? (
        <Text selectable style={[style, styles.preview]}>
          {value}
        </Text>
      ) : null}
    </View>
  );
}

export function ReviewDetails({ children, label }: React.PropsWithChildren<{ label?: string }>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.details}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(previous => !previous)}
        style={styles.detailsToggle}
      >
        <Text style={styles.detailsLabel}>{label ?? t('review.details')}</Text>
        <SmallChevron color={theme.colors.textSecondary} up={expanded} />
      </Pressable>
      {expanded ? <View style={styles.content}>{children}</View> : null}
    </View>
  );
}
