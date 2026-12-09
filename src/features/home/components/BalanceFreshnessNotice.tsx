import React from 'react';
import { Text, View } from 'react-native';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import type { BalanceDisplayState } from '../balanceReadModel';
import { createStyles } from '../styles';

type Props = Readonly<{
  state: BalanceDisplayState;
  onRefresh: () => void;
  showRefreshStatus?: boolean;
  retryOnFailure?: boolean;
}>;
export function BalanceFreshnessNotice({ state, onRefresh, showRefreshStatus = true, retryOnFailure = false }: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  if (state.kind !== 'ready' || (!state.stale && !state.refreshFailed) || state.refreshing) return null;
  const key = state.refreshFailed ? 'balance.cache.failed' : 'balance.cache.stale';
  return (
    <View style={showRefreshStatus ? styles.freshness : styles.balanceHint}>
      <Text accessibilityLiveRegion="polite" style={showRefreshStatus ? styles.stateText : styles.balanceHintText}>
        {t(key)}
      </Text>
      {retryOnFailure && state.refreshFailed ? (
        <View style={styles.balanceRetry}>
          <NativeButton label={t('balance.cache.retry')} size="sm" variant="quiet" onPress={onRefresh} />
        </View>
      ) : null}
    </View>
  );
}
