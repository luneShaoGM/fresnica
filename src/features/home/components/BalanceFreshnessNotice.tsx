import React from 'react';
import { Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import type { BalanceDisplayState } from '../balanceReadModel';
import { createStyles } from '../styles';

type Props = Readonly<{ state: BalanceDisplayState; onRefresh: () => void; showRefreshStatus?: boolean }>;
export function BalanceFreshnessNotice({ state, showRefreshStatus = true }: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  if (state.kind !== 'ready' || (!state.stale && !state.refreshFailed) || state.refreshing) return null;
  const key = state.refreshFailed ? 'balance.cache.failed' : 'balance.cache.stale';
  return (
    <View style={showRefreshStatus ? styles.freshness : styles.balanceHint}>
      <Text accessibilityLiveRegion="polite" style={showRefreshStatus ? styles.stateText : styles.balanceHintText}>
        {t(key)}
      </Text>
    </View>
  );
}
