import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { AccountRecord } from '@capabilities/account/types';
import type { StellarPaymentAsset } from '@capabilities/stellar/types';
import { assetKey } from '@capabilities/stellar/classicAmounts';
import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { formatDisplayAmount } from '@ui/formatDisplayAmount';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import { swapAssetCode } from './swapDisplay';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import {
  loadActionsSwapSources,
  type ActionsSwapSource,
  type SwapPreviewProductDependencies,
} from './swapPreviewProductFlow';
import { createSwapPreviewStyles } from './styles';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; sources: readonly ActionsSwapSource[]; isCurrent: () => boolean }
  | { kind: 'failed'; reason: 'empty' | 'assets' | 'session' | 'unavailable' }
  | { kind: 'recovery' }
  | { kind: 'chosen'; asset: StellarPaymentAsset };
export function ActionsSwapEntry({
  account,
  dependencies,
  captureSession,
  foreground,
  onBack,
  renderRecovery,
  children,
}: Readonly<{
  account: AccountRecord;
  dependencies: SwapPreviewProductDependencies;
  captureSession: () => () => boolean;
  foreground: boolean;
  onBack: () => void;
  renderRecovery: () => React.ReactNode;
  children: (asset: StellarPaymentAsset) => React.ReactNode;
}>) {
  const { t } = useLocalization();
  const { service: tokenIcons, snapshot: tokenSettings } = useTokenIconContext();
  const styles = useThemedStyles(createSwapPreviewStyles);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [retry, setRetry] = useState(0);
  const phase = useRef(state);
  phase.current = state;
  const foregroundRef = useRef(foreground);
  foregroundRef.current = foreground;
  const retired = useRef(false);
  const publish = useCallback((value: State) => {
    phase.current = value;
    setState(value);
  }, []);
  useEffect(() => {
    // Once entry is complete, the existing Swap screen owns its full lifecycle.
    if (phase.current.kind === 'chosen' || phase.current.kind === 'recovery' || retired.current) return;
    let current = true;
    const session = captureSession();
    const valid = () =>
      current &&
      !retired.current &&
      phase.current.kind !== 'chosen' &&
      phase.current.kind !== 'recovery' &&
      foregroundRef.current &&
      session();
    publish({ kind: 'loading' });
    if (!valid()) {
      publish({ kind: 'failed', reason: 'session' });
      return;
    }
    Promise.resolve()
      .then(() => (valid() ? loadActionsSwapSources(dependencies, account, valid) : undefined))
      .then(sources => {
        if (!sources || !valid()) return;
        publish(
          sources.length === 0
            ? { kind: 'failed', reason: 'empty' }
            : sources.length === 1
              ? { kind: 'chosen', asset: sources[0].asset }
              : { kind: 'ready', sources, isCurrent: valid },
        );
      })
      .catch(error => {
        if (!valid()) return;
        const reason = error instanceof Error && error.message === 'swap-assets-unavailable' ? 'assets' : 'unavailable';
        publish({ kind: 'failed', reason });
      });
    return () => {
      current = false;
    };
  }, [account, dependencies, captureSession, foreground, retry, publish]);
  if (state.kind === 'chosen') return <>{children(state.asset)}</>;
  if (state.kind === 'recovery') return <>{renderRecovery()}</>;
  const recoverySession = captureSession();
  const close = () => {
    if (retired.current) return;
    retired.current = true;
    onBack();
  };
  const subtitle = cachedAssetSubtitles(
    state.kind === 'ready' ? state.sources.map(source => source.asset) : [],
    asset => tokenSettings.enabled ? tokenIcons?.readDomain(asset) : undefined,
  );
  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        title={t('actions.swap.choose')}
        backLabel={t('common.back')}
        onBack={close}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <NativeButton
          label={t('swap.history.title')}
          disabled={!foreground}
          onPress={() => {
            if (
              retired.current ||
              !foregroundRef.current ||
              phase.current.kind === 'chosen' ||
              phase.current.kind === 'recovery' ||
              !recoverySession()
            )
              return;
            publish({ kind: 'recovery' });
          }}
          variant="secondary"
        />
        {state.kind === 'loading' ? <ListLoadingPlaceholder title={t('swap.preview.loading')} /> : null}
        {state.kind === 'failed' ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {t(
                state.reason === 'empty'
                  ? 'actions.swap.noSources'
                  : state.reason === 'assets'
                    ? 'swap.error.assets'
                    : state.reason === 'session'
                      ? 'swap.error.session'
                      : 'nav.accountUnavailable',
              )}
            </Text>
            <NativeButton
              label={t('swap.preview.retryAssets')}
              disabled={!foreground}
              onPress={() => {
                if (!retired.current) setRetry(value => value + 1);
              }}
            />
          </>
        ) : null}
        {state.kind === 'ready' ? (
          <>
            <View style={styles.row}>
              <Text style={styles.label}>{t('send.form.asset')}</Text>
              <Text style={styles.label}>{t('swap.form.spendable')}</Text>
            </View>
            {state.sources.map(source => {
              const code = swapAssetCode(source.asset);
              const issuer = source.asset.kind === 'credit' ? source.asset.issuer : undefined;
              const balance = `${formatDisplayAmount(source.spendable)} ${code}`;
              const asset = source.asset.kind === 'native' ? ({ kind: 'native', code: 'XLM' } as const) : source.asset;
              const identity = asset.kind === 'credit' ? subtitle(asset) : undefined;
              return (
                <Pressable
                  key={assetKey(source.asset)}
                  accessibilityRole="button"
                  accessibilityLabel={[code, issuer, balance].filter(Boolean).join(', ')}
                  accessibilityState={{ disabled: !foreground }}
                  disabled={!foreground}
                  onPress={() => {
                    if (phase.current !== state || !state.isCurrent() || !state.sources.includes(source)) return;
                    publish({ kind: 'chosen', asset: source.asset });
                  }}
                  style={styles.route}
                >
                  <View style={styles.row}>
                    <View style={styles.sourceIdentity}>
                      <TokenAssetIcon asset={asset} />
                      <View style={styles.sourceNames}>
                        <Text style={styles.text}>{code}</Text>
                        {identity ? (
                          <Text numberOfLines={identity.numberOfLines} style={styles.secondary}>
                            {identity.text}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <Text style={[styles.text, styles.rowLabel]}>{balance}</Text>
                  </View>
                </Pressable>
              );
            })}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
