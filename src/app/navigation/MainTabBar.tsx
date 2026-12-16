import type { DappCatalogPort, DappCatalogEntry } from '@capabilities/dapp-catalog/catalog';
import { prefersActivityFexShortcut } from '@capabilities/preferences/generalPreferences';
import { ActionsFeatured } from '@features/dapps/ActionsFeatured/ActionsFeatured';
import type { NodeReadFailure } from '@capabilities/network/NodeReadError';
import { AppIcon, type AppIconName } from '@ui/components/AppIcon';
import { AppBrandMark } from '@ui/components/AppBrandMark';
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

const TAB_ICONS: Readonly<Record<MainTab, AppIconName>> = {
  home: 'house',
  activity: 'history',
  dapps: 'navigationDapps',
  settings: 'navigationSettings',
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
  const actionsSession = useRef<
    | {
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
      actionsSession.current = undefined;
    },
    [],
  );
  const styles = useThemedStyles(createStyles);
  const { activeOverlayId, present, dismiss } = useOverlay();
  actionsSession.current = {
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
            const current = actionsSession.current;
            if (
              !current?.showFex ||
              !current.foreground ||
              current.actionsOpen ||
              current.accountId !== selectedAccountId ||
              current.catalog !== catalog ||
              current.routeKey !== activeRoute.key
            )
              return;
            navigation.navigate('dapps', {
              screen: 'dapps',
              params: { openFex: true, fexReturnTab: activeTab === 'dapps' ? undefined : activeTab },
            });
          }}
          style={({ pressed }) => [styles.tab, pressed ? styles.pressed : undefined]}
        >
          <AppIcon name="switchAssets" size={20} color={styles.tabText.color} />
          <Text style={styles.tabText}>{t('nav.fex')}</Text>
        </Pressable>
      );
    }

    const onPress = () => {
      if (tab === 'activity' && actionsSession.current?.showFex) return;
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
        <AppIcon name={TAB_ICONS[tab]} size={20} color={focused ? styles.selectedTabText.color : styles.tabText.color} />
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
    const selectSwap = () => {
      const current = actionsSession.current;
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
      actionsSession.current = { ...current, actionsOpen: false };
      dismiss();
      navigation.navigate('home', { screen: 'swap', initial: false, params: { accountId: selectedAccountId, selectSource: true } });
    };
    const openScanner = () => {
      const current = actionsSession.current;
      if (
        !currentPresentation || !selectedAccountId ||
        current?.accountId !== selectedAccountId || !current.foreground ||
        !current.actionsOpen || current.routeKey !== activeRoute.key
      ) return;
      actionsSession.current = { ...current, actionsOpen: false };
      dismiss();
      navigation.navigate('home', {
        screen: 'request',
        initial: false,
        params: { accountId: selectedAccountId, initialScan: true },
      });
    };
    present(
      ACTIONS_OVERLAY_ID,
      <ActionsScrollView
        bounces={false}
        style={styles.actionsScroll}
        contentContainerStyle={styles.actionsContent}
      >
        {catalog ? (
          <ActionsFeaturedOverlay
            catalog={catalog}
            foreground={foreground}
            online={online}
            onOpen={(entry, fresh) => {
              if (
                !currentPresentation ||
                !actionsSession.current?.foreground ||
                actionsSession.current.routeKey !== activeRoute.key ||
                !selectedAccountId ||
                actionsSession.current?.accountId !== selectedAccountId ||
                actionsSession.current?.catalog !== catalog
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
        <View style={styles.quickActionsSection}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {t('nav.quickActions')}
          </Text>
          <View style={styles.actionRow}>
            {PRODUCT_ACTIONS.map(action => {
              const enabled = !!selectedAccountId && actionAvailability[action];
              const label = t('nav.swap');
              const status = enabled || actionState === 'inactive'
                ? undefined
                : t(
                    actionState === 'read-only'
                      ? 'nav.accountReadOnly'
                      : actionState === 'checking'
                        ? 'nav.accountChecking'
                        : 'nav.accountUnavailable',
                  );
              return (
                <Pressable
                  accessibilityLabel={status ? `${label}, ${status}` : label}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !enabled }}
                  disabled={!enabled}
                  key={action}
                  onPress={selectSwap}
                  style={({ pressed }) => [styles.actionItem, !enabled && styles.actionItemDisabled, pressed && styles.pressed]}
                >
                  <AppIcon name="arrowRightLeft" size={21} color={!enabled ? styles.disabledActionLabel.color : styles.selectedTabText.color} />
                  <View style={styles.actionCopy}>
                    <Text style={[styles.actionLabel, !enabled ? styles.disabledActionLabel : undefined]}>{label}</Text>
                    {status ? <Text style={styles.actionReason}>{status}</Text> : null}
                  </View>
                </Pressable>
              );
            })}
            {showFex ? (
              <Pressable
                accessibilityLabel={t('nav.activity')}
                accessibilityRole="button"
                onPress={() => {
                  const current = actionsSession.current;
                  if (
                    !currentPresentation ||
                    !current?.showFex ||
                    !current.foreground ||
                    !current.actionsOpen ||
                    current.accountId !== selectedAccountId ||
                    current.catalog !== catalog
                  )
                    return;
                  actionsSession.current = { ...current, actionsOpen: false };
                  dismiss();
                  navigation.navigate('activity', { screen: 'activity' });
                }}
                style={({ pressed }) => [styles.actionItem, pressed ? styles.pressed : undefined]}
              >
                <AppIcon name="history" size={21} color={styles.selectedTabText.color} />
                <Text style={styles.actionLabel}>{t('nav.activity')}</Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            accessibilityLabel={t('actions.scan')}
            accessibilityRole="button"
            onPress={openScanner}
            style={({ pressed }) => [styles.scanAction, pressed && styles.pressed]}
          >
            <AppIcon name="scan" size={21} color={styles.scanLabel.color} />
            <Text style={styles.scanLabel}>{t('actions.scan')}</Text>
          </Pressable>
        </View>
      </ActionsScrollView>,
      {
        statusBarContent: 'light',
        presentation: 'sheet',
        title: t('nav.actions'),
        closeLabel: t('nav.actionsClose'),
        dismissHandlePanelLabel: t('nav.actions'),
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
      <SafeAreaView edges={['right', 'bottom', 'left']} style={styles.tabBarFrame}>
        <View style={styles.tabBar}>
          {renderTab(0)}
          {renderTab(1)}
          <Pressable
            accessibilityLabel={t('nav.actions')}
            accessibilityRole="button"
            accessibilityState={{ expanded: activeOverlayId === ACTIONS_OVERLAY_ID, disabled: !selectedAccountId }}
            disabled={!selectedAccountId}
            onPress={openActions}
            style={({ pressed }) => [
              styles.tab,
              !selectedAccountId ? styles.actionItemDisabled : undefined,
              pressed ? styles.pressed : undefined,
            ]}
          >
            <View style={styles.actionsTile}>
              <AppBrandMark variant="actions" />
            </View>
          </Pressable>
          {renderTab(2)}
          {renderTab(3)}
        </View>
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
