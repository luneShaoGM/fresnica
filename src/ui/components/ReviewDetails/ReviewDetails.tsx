import React, { useState } from 'react';
import { Pressable, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { useLocalization } from '../../../locale';
import { formatPublicAddress, formatPublicIdentifier } from '../../formatPublicAddress';
import { useAppTheme, useThemedStyles } from '../../theme';
import { AppIcon } from '../AppIcon';
import { SmallChevron } from '../SmallIcons';
import { createStyles } from './styles';

// This projection is for presentation only. Never use it for identity matching.
const addressToken = /^(?:[GC][A-Z2-7]{55}|M[A-Z2-7]{68})$/;
const reviewToken = /\b(?:[GC][A-Z2-7]{55}|M[A-Z2-7]{68}|[0-9a-fA-F]{64}(?:[0-9a-fA-F]{8})?)\b/g;

function compactReviewToken(value: string): string {
  return addressToken.test(value) ? formatPublicAddress(value) : formatPublicIdentifier(value, 6);
}

export function findReviewValueCollisions(values: readonly (string | undefined)[]): ReadonlySet<string> {
  const firstBySummary = new Map<string, string>();
  const collisions = new Set<string>();
  for (const value of values) {
    for (const [full] of (value ?? '').matchAll(reviewToken)) {
      const summary = compactReviewToken(full);
      const previous = firstBySummary.get(summary);
      if (previous === undefined) firstBySummary.set(summary, full);
      else if (previous !== full) {
        collisions.add(previous);
        collisions.add(full);
      }
    }
  }
  return collisions;
}

export function hasReviewValueCollision(value: string, collisions: ReadonlySet<string>): boolean {
  for (const [token] of value.matchAll(reviewToken)) {
    if (collisions.has(token)) return true;
  }
  return false;
}

export function compactReviewValue(value: string): string {
  const collisions = findReviewValueCollisions([value]);
  return value.replace(reviewToken, full => (collisions.has(full) ? full : compactReviewToken(full)));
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
  summaryLabel,
}: Readonly<{
  value: string;
  style?: StyleProp<TextStyle>;
  inRow?: boolean;
  forceFull?: boolean;
  summaryLabel?: string;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const summary = forceFull ? value : summaryLabel || compactReviewValue(value);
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
        accessibilityLabel={summaryLabel && !forceFull ? `${summaryLabel}, ${value}` : value}
        accessibilityHint={t(expanded ? 'review.hideValue' : 'review.showValue')}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(previous => !previous)}
        style={styles.toggle}
      >
        <Text numberOfLines={summaryLabel ? 1 : undefined} style={[style, styles.preview]}>
          {summary}
        </Text>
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

export function ReviewRows({ children }: React.PropsWithChildren) {
  const styles = useThemedStyles(createStyles);
  return (
    <View>
      {React.Children.toArray(children).map((row, index) => (
        <View key={index} style={[styles.dividedRow, index > 0 ? styles.rowDivider : undefined]}>
          {row}
        </View>
      ))}
    </View>
  );
}

export function ReviewDetails({
  children,
  label,
  appearance,
  alwaysOpen = false,
}: React.PropsWithChildren<{ label?: string; appearance?: 'card' | 'section'; alwaysOpen?: boolean }>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const theme = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  if (alwaysOpen) {
    return (
      <View style={appearance === 'card' ? styles.cardContent : styles.details}>
        <Text accessibilityRole="header" style={styles.staticHeading}>
          {label ?? t('review.details')}
        </Text>
        {children}
      </View>
    );
  }
  return (
    <View style={appearance ? styles.detailsCard : styles.details}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(previous => !previous)}
        style={
          appearance
            ? [styles.detailsToggle, styles.cardToggle, expanded ? styles.cardToggleExpanded : undefined]
            : styles.detailsToggle
        }
      >
        <Text style={styles.detailsLabel}>{label ?? t('review.details')}</Text>
        {appearance ? (
          <AppIcon name={expanded ? 'chevronUp' : 'chevronDown'} color={theme.colors.textSecondary} size={18} />
        ) : (
          <SmallChevron color={theme.colors.textSecondary} up={expanded} />
        )}
      </Pressable>
      {expanded ? (
        <View style={appearance === 'card' ? [styles.content, styles.cardContent] : styles.content}>{children}</View>
      ) : null}
    </View>
  );
}
