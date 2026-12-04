import { uniqueCatalogTitlesByOrigin, type DappCatalogPort, type DappCatalogEntry } from '@capabilities/dapp-catalog/catalog';
import { prefersActivityFexShortcut } from '@capabilities/preferences/generalPreferences';
import { ActionsFeatured } from '@features/dapps/ActionsFeatured/ActionsFeatured';
import type { DappRecentHistory } from '@capabilities/dapp-interaction/dappRecentHistory';
import { useDappRecent } from '@features/dapps/useDappRecent';
import type { NodeReadFailure } from '@capabilities/network/NodeReadError';
import { NativeButton } from '@ui/components/NativeButton';
import React, { useCallback, useEffect, useRef } from 'react';
import type { AccountSyncMode } from '@capabilities/account-sync/AccountEffects';
import { Pressable, Text, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useThemedStyles } from '@ui/theme';

import { useLocalization } from '../../locale';
import { useOverlay } from '../OverlayHost';
import { createStyles } from './MainTabBar.styles';
import { ActionsScrollView, useActionsCardsViewport } from './ActionsScrollView';
import { PRODUCT_ACTIONS, type MainTab, type ProductAction } from './productRoutes';

const TAB_LABEL_KEYS: Readonly<Record<MainTab, string>> = {
  home: 'nav.home',
  activity: 'nav.activity',
  dapps: 'nav.dapps',
  settings: 'nav.settings',
};

const ROOT_ROUTE_BY_TAB: Readonly<Record<MainTab, string>> = {
  home: 'home',
  activity: 'activity',
  dapps: 'dapps',
  settings: 'settings-home',
};

const ACTIONS_OVERLAY_ID = 'actions';

export type MainTabBarProps = BottomTabBarProps &
  Readonly<{
    selectedAccountId?: string;
    recentHistory?: DappRecentHistory;
    catalog?: DappCatalogPort;
    prepareFeaturedLaunch?: (entry: DappCatalogEntry, fresh: boolean) => boolean;
    foreground?: boolean;
    online?: boolean;
    syncMode?: AccountSyncMode;
    nodePhase?: 'checking' | 'healthy' | 'cooldown' | 'wrong-network' | 'paused' | 'closed';
    nodeFailure?: NodeReadFailure;
    onRetryNode?: () => void;
    actionAvailability: Readonly<Record<ProductAction, boolean>>;
    actionState?: 'inactive' | 'checking' | 'unavailable' | 'read-only';
  }>;

export function MainTabBar({
  state,
  descriptors,
  navigation,
  selectedAccountId,
  recentHistory,
  catalog,
  prepareFeaturedLaunch,
  foreground = true,
  online = true,
  actionAvailability,
  actionState,
  nodePhase,
  nodeFailure,
  onRetryNode,
}: MainTabBarProps) {
  const { t, locale, displayPreferences } = useLocalization();
  const showFex = !!selectedAccountId && prefersActivityFexShortcut(locale, displayPreferences?.activityFexShortcut);
  const recent = useDappRecent(recentHistory);
  const recentSession = useRef<
    | {
        history?: DappRecentHistory;
        accountId?: string;
        catalog?: DappCatalogPort;
        swapAvailable: boolean;
        foreground: boolean;
        actionsOpen: boolean;
        showFex: boolean;
        routeKey: string;
      }
    | undefined
  >(undefined);

  useEffect(
    () => () => {
      recentSession.current = undefined;
    },
    [],
  );
  const styles = useThemedStyles(createStyles);
  const { activeOverlayId, present, dismiss } = useOverlay();
  recentSession.current = {
    history: recentHistory,
    accountId: selectedAccountId,
    catalog,
    swapAvailable: actionAvailability.swap,
    foreground,
    actionsOpen: activeOverlayId === ACTIONS_OVERLAY_ID,
    showFex,
    routeKey: state.routes[state.index].key,
  };

  const activeRoute = state.routes[state.index];
  const activeTab = activeRoute.name as MainTab;
  const focusedChildRoute = getFocusedRouteNameFromRoute(activeRoute);

  const renderTab = (index: number) => {
    const route = state.routes[index];
    const tab = route.name as MainTab;
    const focused = state.index === index;
    const options = descriptors[route.key].options;

    if (tab === 'activity' && showFex) {
      return (
        <Pressable
          accessibilityLabel={t('nav.fex')}
          accessibilityRole="button"
          key="fex-shortcut"
          onPress={() => {
            const current = recentSession.current;
            if (
              !current?.showFex ||
              !current.foreground ||
              current.actionsOpen ||
              current.accountId !== selectedAccountId ||
              current.catalog !== catalog ||
              current.routeKey !== activeRoute.key
            )
              return;
            navigation.navigate('dapps', { screen: 'dapps', params: { openFex: true } });
          }}
          style={({ pressed }) => [styles.tab, pressed ? styles.pressed : undefined]}
        >
          <Text style={styles.tabText}>{t('nav.fex')}</Text>
        </Pressable>
      );
    }

    const onPress = () => {
      if (tab === 'activity' && recentSession.current?.showFex) return;
      const event = navigation.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      if (!focused && !event.defaultPrevented) {
        navigation.navigate(route.name);
      }
    };

    const onLongPress = () => {
      navigation.emit({ type: 'tabLongPress', target: route.key });
    };

    return (
      <Pressable
        accessibilityLabel={options.tabBarAccessibilityLabel ?? t(TAB_LABEL_KEYS[tab])}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        key={route.key}
        onLongPress={onLongPress}
        onPress={onPress}
        style={({ pressed }) => [styles.tab, pressed ? styles.pressed : undefined]}
      >
        <Text style={[styles.tabText, focused ? styles.selectedTabText : undefined]}>{t(TAB_LABEL_KEYS[tab])}</Text>
      </Pressable>
    );
  };

  const openActions = useCallback(() => {
    if (!selectedAccountId) {
      dismiss();
      return;
    }
    let currentPresentation = true;
    let recentTitles: ReadonlyMap<string, string> | undefined;
    if (recent.origins.length) {
      try {
        const stored = catalog?.readCached?.();
        if (stored?.kind === 'ready') recentTitles = uniqueCatalogTitlesByOrigin(stored.entries);
      } catch {
        // The label is optional; keep the actual public origin on cache failure.
      }
    }
    const selectSwap = () => {
      const current = recentSession.current;
      if (
        !currentPresentation ||
        !selectedAccountId ||
        !actionAvailability.swap ||
        current?.accountId !== selectedAccountId ||
        current.catalog !== catalog ||
        !current.swapAvailable ||
        !current.foreground ||
        !current.actionsOpen
      )
        return;
      recentSession.current = { ...current, actionsOpen: false };
      dismiss();
      navigation.navigate('home', { screen: 'swap', params: { accountId: selectedAccountId, selectSource: true } });
    };
    const openIngress = (mode: 'scan' | 'paste') => {
      const current = recentSession.current;
      if (
        !currentPresentation || !selectedAccountId ||
        current?.accountId !== selectedAccountId || !current.foreground ||
        !current.actionsOpen || current.routeKey !== activeRoute.key
      ) return;
      recentSession.current = { ...current, actionsOpen: false };
      dismiss();
      navigation.navigate('home', {
        screen: 'request',
        params: { accountId: selectedAccountId, ...(mode === 'scan' ? { initialScan: true } : { initialPaste: true }) },
      });
    };
    present(
      ACTIONS_OVERLAY_ID,
      <ActionsScrollView bounces={false} style={styles.actionsScroll} contentContainerStyle={styles.actionsContent}>
        <View style={styles.actionsHeader}>
          <Text accessibilityRole="header" style={styles.actionsTitle}>
            {t('nav.actions')}
          </Text>
          <Pressable
            accessibilityLabel={t('nav.actionsClose')}
            accessibilityRole="button"
            onPress={dismiss}
            style={styles.closeButton}
          >
            <Text style={styles.actionLabel}>{t('nav.actionsClose')}</Text>
          </Pressable>
        </View>
        {recent.origins.length > 0 || recent.unavailable ? (
          <View style={styles.recentSection}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              {t('dapps.catalog.recent')}
            </Text>
            {recent.unavailable ? (
              <>
                <Text accessibilityLiveRegion="polite" style={styles.actionStatus}>
                  {t('dapps.website.recentUnavailable')}
                </Text>
                <NativeButton label={t('dapps.catalog.retry')} onPress={recentHistory?.retry} variant="secondary" />
              </>
            ) : null}
            {recent.origins.slice(0, 4).map(origin => {
              const hostname = new URL(origin).hostname;
              const title = recentTitles?.get(origin);
              return (
                <Pressable
                  key={origin}
                  accessibilityRole="button"
                  accessibilityLabel={title ? `${title} · ${origin}` : origin}
                  onPress={() => {
                    if (
                      !selectedAccountId ||
                      recentSession.current?.history !== recentHistory ||
                      recentSession.current?.accountId !== selectedAccountId
                    )
                      return;
                    dismiss();
                    navigation.navigate('dapps', { screen: 'dapps', params: { scannedUrl: origin } });
                  }}
                  style={({ pressed }) => [styles.recentItem, pressed ? styles.pressed : undefined]}
                >
                  <View
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={styles.recentIcon}
                  >
                    <Text style={styles.actionLabel}>{hostname.slice(0, 2).toUpperCase()}</Text>
                  </View>
                  <View style={styles.recentIdentity}>
                    <Text numberOfLines={1} style={styles.recentName}>{title ?? hostname}</Text>
                    <Text style={styles.actionStatus}>{origin}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {catalog ? (
          <ActionsFeaturedOverlay
            catalog={catalog}
            foreground={foreground}
            online={online}
            onOpen={(entry, fresh) => {
              if (
                !currentPresentation ||
                !recentSession.current?.foreground ||
                recentSession.current.routeKey !== activeRoute.key ||
                !selectedAccountId ||
                recentSession.current?.accountId !== selectedAccountId ||
                recentSession.current?.catalog !== catalog
              )
                return false;
              dismiss();
              if (prepareFeaturedLaunch?.(entry, fresh)) {
                // Keep the directory below the browser even on a cold tab.
                navigation.navigate('dapps', { screen: 'dapp-browser', initial: false, params: { url: entry.websiteUrl } });
              } else {
                navigation.navigate('dapps', { screen: 'dapps', params: { scannedUrl: entry.websiteUrl } });
              }
              return true;
            }}
          />
        ) : null}
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {t('nav.quickActions')}
        </Text>
        <View style={styles.actionRow}>
          {PRODUCT_ACTIONS.map(action => {
            const enabled = !!selectedAccountId && actionAvailability[action];
            const label = t('nav.swap');
            return (
              <Pressable
                accessibilityLabel={label}
                accessibilityRole="button"
                accessibilityState={{ disabled: !enabled }}
                disabled={!enabled}
                key={action}
                onPress={selectSwap}
                style={({ pressed }) => [styles.actionItem, pressed ? styles.pressed : undefined]}
              >
                <Text style={[styles.actionLabel, !enabled ? styles.disabledActionLabel : undefined]}>{label}</Text>
                {!enabled ? (
                  <Text style={styles.actionStatus}>
                    {t(
                      actionState === 'read-only'
                        ? 'nav.accountReadOnly'
                        : actionState === 'inactive'
                          ? 'nav.accountInactive'
                          : actionState === 'checking'
                            ? 'nav.accountChecking'
                            : 'nav.accountUnavailable',
                    )}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
          {showFex ? (
            <Pressable
              accessibilityLabel={t('nav.activity')}
              accessibilityRole="button"
              onPress={() => {
                const current = recentSession.current;
                if (
                  !currentPresentation ||
                  !current?.showFex ||
                  !current.foreground ||
                  !current.actionsOpen ||
                  current.accountId !== selectedAccountId ||
                  current.catalog !== catalog
                )
                  return;
                recentSession.current = { ...current, actionsOpen: false };
                dismiss();
                navigation.navigate('activity', { screen: 'activity' });
              }}
              style={({ pressed }) => [styles.actionItem, pressed ? styles.pressed : undefined]}
            >
              <Text style={styles.actionLabel}>{t('nav.activity')}</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityLabel={t('actions.scan')}
            accessibilityRole="button"
            onPress={() => openIngress('scan')}
            style={({ pressed }) => [styles.scanAction, pressed ? styles.pressed : undefined]}
          >
            <Text style={styles.actionLabel}>{t('actions.scan')}</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityLabel={t('request.ingress.paste')}
          accessibilityRole="button"
          onPress={() => openIngress('paste')}
          style={({ pressed }) => [styles.actionItem, { flex: 0 }, pressed ? styles.pressed : undefined]}
        >
          <Text style={styles.actionLabel}>{t('request.ingress.paste')}</Text>
        </Pressable>
      </ActionsScrollView>,
      {
        statusBarContent: 'light',
        presentation: 'sheet',
        closeLabel: t('nav.actionsClose'),
        dragDismissLabel: t('nav.actionsDragClose'),
        onRetire: () => {
          currentPresentation = false;
        },
      },
    );
  }, [
    actionAvailability,
    actionState,
    dismiss,
    navigation,
    present,
    selectedAccountId,
    styles,
    t,
    recent,
    recentHistory,
    catalog,
    prepareFeaturedLaunch,
    foreground,
    online,
    showFex,
    activeRoute.key,
  ]);

  useEffect(() => {
    if (activeOverlayId === ACTIONS_OVERLAY_ID) openActions();
  }, [activeOverlayId, openActions]);

  if (focusedChildRoute && focusedChildRoute !== ROOT_ROUTE_BY_TAB[activeTab]) return null;

  return (
    <View>
      {nodePhase === 'cooldown' || nodePhase === 'wrong-network' ? (
        <View style={styles.nodeNotice}>
          <Text accessibilityLiveRegion="polite" style={styles.syncNotice}>
            {t(
              nodePhase === 'wrong-network'
                ? 'node.read.wrongNetwork'
                : nodeFailure === 'rate-limited'
                  ? 'node.read.rateLimited'
                  : 'node.read.unavailable',
            )}
          </Text>
          {onRetryNode ? (
            <NativeButton label={t('node.read.retry')} onPress={onRetryNode} size="sm" variant="secondary" />
          ) : null}
        </View>
      ) : null}
      <SafeAreaView edges={['right', 'bottom', 'left']} style={styles.tabBar}>
        {renderTab(0)}
        {renderTab(1)}
        <View style={styles.actionsSlot}>
          <Pressable
            accessibilityLabel={t('nav.actions')}
            accessibilityRole="button"
            accessibilityState={{ expanded: activeOverlayId === ACTIONS_OVERLAY_ID, disabled: !selectedAccountId }}
            disabled={!selectedAccountId}
            onPress={openActions}
            style={({ pressed }) => [
              styles.actionsButton,
              !selectedAccountId ? styles.actionItemDisabled : undefined,
              pressed ? styles.pressed : undefined,
            ]}
          >
            <Text accessibilityElementsHidden style={styles.actionsPlus}>
              +
            </Text>
            <Text style={styles.actionsLabel}>{t('nav.actions')}</Text>
          </Pressable>
        </View>
        {renderTab(2)}
        {renderTab(3)}
      </SafeAreaView>
    </View>
  );
}

// The host keeps closing content mounted; subscribe here so hidden content retires its work.
function ActionsFeaturedOverlay({
  foreground,
  ...props
}: Omit<
  React.ComponentProps<typeof ActionsFeatured>,
  'active' | 'inVerticalViewport' | 'onLayout' | 'onCardsLayout'
> & { foreground: boolean }) {
  const { activeOverlayId } = useOverlay();
  const cardsViewport = useActionsCardsViewport();
  return (
    <ActionsFeatured {...props} {...cardsViewport} active={foreground && activeOverlayId === ACTIONS_OVERLAY_ID} />
  );
}
