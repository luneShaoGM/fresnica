import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Animated, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import type { NodeHealthMonitor } from '@capabilities/network/NodeHealthMonitor';
import {
  isNodeAvailable,
  NETWORKS,
  normalizeHorizonEndpoint,
  type NetworkId,
} from '@capabilities/network/networkPreferences';
import { NetworkRadio } from './NetworkRadio';
import { AppIcon, type AppIconName } from '@ui/components/AppIcon';
import { AppModal, Field } from '@ui/components';
import { BottomSheet, BottomSheetTitleDivider } from '@ui/components/BottomSheet';
import { NativeButton } from '@ui/components/NativeButton';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { SelectField } from '@ui/components/SelectField';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { networkSettingsError } from './NetworkManagement';
import { NetworkNodeConfirmationDialog } from './NetworkNodeConfirmationDialog';
import { createStyles } from './NetworkSwitchModal.styles';

type Prompt =
  | { kind: 'select' | 'remove' | 'added' | 'edit'; id: NetworkId; endpoint: string }
  | { kind: 'add'; id: NetworkId };

export function NetworkSwitchModal({
  settings,
  monitor,
  onClose,
  mode = 'browser',
  onSelectNode,
  onRemoveNode,
}: Readonly<{
  settings: NetworkSettings;
  monitor?: NodeHealthMonitor;
  onClose: () => void;
  mode?: 'home' | 'browser';
  onSelectNode?: NetworkSettings['selectNode'];
  onRemoveNode?: NetworkSettings['removeNode'];
}>) {
  const { preferences, busy, interruption, tests } = useSyncExternalStore(settings.subscribe, settings.getSnapshot);
  const [expanded, setExpanded] = useState<NetworkId>(preferences.networkId);
  const [prompt, setPrompt] = useState<Prompt>();
  const [endpointInput, setEndpointInput] = useState('');
  const [error, setError] = useState<string>();
  const [homeScreen, setHomeScreen] = useState<'overview' | 'manage'>('overview');
  // Owning a review draft keeps management from activating any node.
  const [managedReview, setManagedReview] = useState<Readonly<{ id: NetworkId; endpoint: string }>>();
  const epoch = useRef(0);
  const homeCrossNetworkReview =
    mode === 'home' && prompt?.kind === 'select' && preferences.networkId !== prompt.id;
  const reviewTitle = useRef<React.ElementRef<typeof Text>>(null);
  const homeReturnFocus = useRef<React.ElementRef<typeof Text>>(null);
  const wasReview = useRef(false);
  const reduceMotion = useRef(true);
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (mode !== 'home') return;
    let active = true;
    const update = (enabled: boolean) => {
      if (active) reduceMotion.current = enabled;
    };
    AccessibilityInfo.isReduceMotionEnabled().then(update, () => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => {
      active = false;
      subscription.remove();
    };
  }, [mode]);
  useLayoutEffect(() => {
    const returning = wasReview.current && !homeCrossNetworkReview;
    wasReview.current = homeCrossNetworkReview;
    if (!homeCrossNetworkReview && !returning) return;
    slide.setValue(reduceMotion.current ? 0 : homeCrossNetworkReview ? 56 : -56);
    const animation = reduceMotion.current ? undefined : Animated.timing(slide, {
      toValue: 0,
      duration: 190,
      useNativeDriver: true,
    });
    animation?.start();
    const frame = requestAnimationFrame(() => {
      const target = (homeCrossNetworkReview ? reviewTitle : homeReturnFocus).current;
      if (target) AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
    });
    return () => {
      animation?.stop();
      slide.setValue(0);
      cancelAnimationFrame(frame);
    };
  }, [homeCrossNetworkReview, slide]);
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const cancel = () => {
    epoch.current += 1;
    settings.cancel();
    onClose();
  };
  useFocusEffect(
    useCallback(
      () => () => {
        epoch.current += 1;
        settings.cancel();
        onClose();
      },
      [settings, onClose],
    ),
  );
  const acknowledgedInterruption = useRef(interruption);
  useEffect(() => {
    if (interruption !== acknowledgedInterruption.current) onClose();
  }, [interruption, onClose]);
  const open = (next: Prompt) => {
    Keyboard.dismiss();
    setError(undefined);
    if (next.kind === 'edit') setEndpointInput(next.endpoint);
    setPrompt(next);
  };
  const run = async (action: () => Promise<unknown>, complete?: () => void) => {
    if (settings.getSnapshot().busy) return;
    const owner = ++epoch.current;
    setError(undefined);
    try {
      await action();
      if (owner === epoch.current) complete?.();
    } catch (failure) {
      if (owner === epoch.current) setError(networkSettingsError(failure));
    }
  };
  const dismissPrompt = () => {
    if (settings.getSnapshot().busy) {
      if (mode === 'browser') {
        cancel();
        return;
      }
      // A deliberate in-sheet Cancel retires the probe but keeps the previous step.
      epoch.current += 1;
      settings.cancel();
      acknowledgedInterruption.current = settings.getSnapshot().interruption;
    }
    Keyboard.dismiss();
    setPrompt(undefined);
    setError(undefined);
  };
  const confirm = async () => {
    if (!prompt || prompt.kind === 'add' || prompt.kind === 'edit' || busy) return;
    const { id, endpoint, kind } = prompt;
    if (kind === 'remove') {
      await run(
        () => {
          if (mode === 'home' && settings.getSnapshot().preferences.endpoints[id] === endpoint)
            throw new Error('selected-node-protected');
          return (onRemoveNode ?? settings.removeNode)(id, endpoint);
        },
        () => setPrompt(undefined),
      );
    } else {
      await run(() => (onSelectNode ?? settings.selectNode)(id, endpoint), onClose);
    }
  };
  const add = async (id: NetworkId) => {
    if (busy || !endpointInput.trim()) return;
    await run(
      () => settings.addNode(id, endpointInput),
      () => {
        const endpoint = normalizeHorizonEndpoint(endpointInput);
        setEndpointInput('');
        if (managedReview) setPrompt(undefined);
        else open({ kind: 'added', id, endpoint });
      },
    );
  };
  const edit = async (id: NetworkId, existing: string) => {
    if (busy || !endpointInput.trim()) return;
    await run(
      () => settings.editNode(id, existing, endpointInput),
      () => {
        if (managedReview?.id === id && managedReview.endpoint === existing) {
          setManagedReview({ ...managedReview, endpoint: normalizeHorizonEndpoint(endpointInput) });
        }
        setEndpointInput('');
        setPrompt(undefined);
      },
    );
  };
  const availableNodes = (id: NetworkId) =>
    [NETWORKS[id].horizonUrl, ...preferences.customNodes[id]].filter(node => isNodeAvailable(preferences, id, node));
  const promptNetwork = prompt ? t(`networkManage.name.${prompt.id}`) : '';
  const networks = (Object.keys(NETWORKS) as NetworkId[])
    .filter(id => id === 'stellar-mainnet' || preferences.developerMode)
    .map(id => {
      const saved = preferences.endpoints[id];
      // A hidden custom default must not hide the policy-allowed built-in network.
      const endpoint = isNodeAvailable(preferences, id, saved) ? saved : NETWORKS[id].horizonUrl;
      return { id, endpoint };
    });

  if (mode === 'browser' && prompt?.kind === 'add') return (
    <AppModal visible onRequestClose={dismissPrompt} presentation="dialog" scrollable title={t('networkSwitch.addEndpoint')}>
      <Field
        label={t('networkSwitch.addEndpoint')}
        placeholder="https://"
        value={endpointInput}
        onChangeText={setEndpointInput}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={2048}
        editable={!busy}
      />
      {error ? <Text accessibilityRole="alert" style={[styles.status, styles.failed]}>{t(error)}</Text> : null}
      <View style={styles.dialogActions}>
        <View style={styles.dialogAction}>
          <NativeButton label={t('networkManage.cancel')} variant="quiet" onPress={dismissPrompt} />
        </View>
        <View style={styles.dialogAction}>
          <NativeButton
            label={t(busy ? 'networkManage.working' : 'networkManage.add')}
            disabled={busy || !endpointInput.trim()}
            onPress={() => add(prompt.id)}
          />
        </View>
      </View>
    </AppModal>
  );
  if (prompt?.kind === 'select' && mode === 'browser') {
    return (
      <NetworkNodeConfirmationDialog
        networkId={prompt.id}
        endpoint={prompt.endpoint}
        switchingNetwork={preferences.networkId !== prompt.id}
        busy={busy}
        error={error}
        onCancel={dismissPrompt}
        onConfirm={confirm}
      />
    );
  }
  if (mode === 'browser' && prompt && prompt.kind !== 'add') {
    const added = prompt.kind === 'added';
    return (
      <AppModal
        visible
        onRequestClose={dismissPrompt}
        presentation="dialog"
        swipeToDismiss={false}
        title={t(added ? 'networkSwitch.added' : 'networkManage.prompt.remove')}
      >
        <ScrollView
          style={styles.dialog}
          contentContainerStyle={styles.dialogContent}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.name}>{promptNetwork}</Text>
          <Text selectable style={styles.endpoint}>{prompt.endpoint}</Text>
          <NativeButton
            disabled={busy}
            onPress={confirm}
            label={t(busy ? 'networkManage.working' : added ? 'networkSwitch.useNow' : 'networkManage.confirm')}
          />
          <NativeButton
            onPress={dismissPrompt}
            variant="quiet"
            label={t(added ? 'networkSwitch.notNow' : 'networkManage.cancel')}
          />
          {error ? (
            <Text accessibilityRole="alert" style={[styles.status, styles.failed]}>
              {t(error)}
            </Text>
          ) : null}
        </ScrollView>
      </AppModal>
    );
  }
  function renderNodeRows(id: NetworkId, endpoint: string) {
    const nodes = managedReview ? availableNodes(id) : [NETWORKS[id].horizonUrl, ...preferences.customNodes[id]];
    return nodes.map((node, index) => {
      const selected = node === endpoint;
      const active = preferences.networkId === id && selected;
      const builtin = node === NETWORKS[id].horizonUrl;
      const result = tests[JSON.stringify([id, node])];
      const select = () => {
        if (!active) open({ kind: 'select', id, endpoint: node });
      };
      if (mode === 'home') {
        const testLabel = t('networkManage.test');
        const useLabel = t('networkManage.select');
        const editLabel = t('networkSwitch.editNode');
        const removeLabel = t('networkManage.remove');
        const testResult = result ? t('networkManage.test.' + result.status) : undefined;
        const actions: { label: string; icon: AppIconName; run: () => void; danger?: boolean; hint?: string }[] = [
          { label: testLabel, icon: 'refresh', hint: testResult, run: () => run(() => settings.testNode(id, node)) },
        ];
        if (!active && !managedReview) actions.push({ label: useLabel, icon: 'check', run: select });
        if (!builtin && !selected) {
          actions.push(
            { label: editLabel, icon: 'pencil', run: () => open({ kind: 'edit', id, endpoint: node }) },
            { label: removeLabel, icon: 'trash', run: () => open({ kind: 'remove', id, endpoint: node }), danger: true },
          );
        }
        return (
          <View key={node} style={[styles.homeNode, index === nodes.length - 1 && styles.lastNode]}>
            <View style={styles.nodeMeta}>
              <Text selectable style={styles.nodeListAddress}>{node}</Text>
              {selected ? <Text style={styles.currentNodeBadge}>{t('networkSwitch.defaultBadge')}</Text> : null}
              {result && testResult ? (
                <View accessible accessibilityRole="image" accessibilityLabel={testResult} accessibilityLiveRegion="polite">
                  <AppIcon
                    name={result.status === 'reachable' ? 'check' : 'warning'}
                    size={16}
                    color={result.status === 'reachable' ? styles.healthy.color : styles.failed.color}
                  />
                </View>
              ) : null}
            </View>
            <View style={styles.nodeIconActions}>
              {actions.map(action => (
                <Pressable
                  key={action.label}
                  accessibilityRole="button"
                  accessibilityLabel={action.label + ': ' + node}
                  accessibilityHint={action.hint}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  style={({ pressed }) => [styles.nodeIconAction, pressed && styles.nodeIconPressed, busy && styles.nodeIconDisabled]}
                  onPress={action.run}
                >
                  <AppIcon name={action.icon} size={18} color={action.danger ? styles.failed.color : styles.glyph.color} />
                </Pressable>
              ))}
            </View>
          </View>
        );
      }
      return (
        <View key={node} style={[styles.node, index === nodes.length - 1 && styles.lastNode]}>
          <View style={styles.nodeText}>
            <Pressable
              disabled={busy || active}
              onPress={select}
              accessibilityRole="button"
              accessibilityLabel={node}
              accessibilityState={{ disabled: busy || active }}
              style={styles.nodeLabel}
            >
              <Text style={styles.nodeEndpoint}>{node}</Text>
              <Text style={styles.status}>
                {t(builtin ? 'networkManage.defaultNode' : 'networkManage.customNode')}
                {active ? ` · ${t('networkHealth.currentNode')}` : ''}
              </Text>
            </Pressable>
            {active && monitor ? <CurrentNodeStatus monitor={monitor} /> : null}
            {result ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.status, result.status === 'reachable' ? styles.healthy : styles.failed]}
              >
                {t(`networkManage.test.${result.status}`)} ·{' '}
                {new Date(result.checkedAt).toLocaleTimeString()}
              </Text>
            ) : !active || !monitor ? (
              <Text style={styles.status}>{t('networkSwitch.notTested')}</Text>
            ) : null}
          </View>
          <View style={styles.actions}>
            <Pressable
              disabled={busy}
              onPress={() => run(() => settings.testNode(id, node))}
              accessibilityRole="button"
              accessibilityLabel={`${t('networkManage.test')}: ${node}`}
              accessibilityState={{ disabled: busy }}
              style={styles.action}
            >
              <AppIcon name="refresh" size={18} color={styles.glyph.color} />
            </Pressable>
            {!builtin ? (
              <Pressable
                disabled={busy}
                onPress={() => open({ kind: 'remove', id, endpoint: node })}
                accessibilityRole="button"
                accessibilityLabel={`${t('networkManage.remove')}: ${node}`}
                accessibilityState={{ disabled: busy }}
                style={styles.action}
              >
                <AppIcon name="trash" size={18} color={styles.glyph.color} />
              </Pressable>
            ) : null}
            <Pressable
              disabled={busy}
              onPress={select}
              accessibilityRole="radio"
              accessibilityLabel={`${t('networkManage.select')}: ${node}`}
              accessibilityState={{ checked: selected, disabled: busy }}
              style={styles.action}
            >
              <NetworkRadio checked={selected} />
            </Pressable>
          </View>
        </View>
      );
    });
  }

  if (mode === 'home') {
    const activeId = preferences.networkId;
    const activeEndpoint = preferences.endpoints[activeId];
    const networkName = (id: NetworkId) => t('networkManage.name.' + id);
    const target = networks.find(network => network.id !== activeId);
    const switchLabel = (id: NetworkId) => t('networkSwitch.switchTo', { network: networkName(id) });
    const management = networks.find(network => network.id === (managedReview?.id ?? expanded));
    const back = () => {
      if (settings.getSnapshot().busy) return;
      setError(undefined);
      if (managedReview) {
        const candidates = availableNodes(managedReview.id);
        const saved = preferences.endpoints[managedReview.id];
        const endpoint = candidates.includes(managedReview.endpoint) ? managedReview.endpoint :
          candidates.includes(saved) ? saved : candidates[0];
        setManagedReview(undefined);
        if (endpoint !== undefined) {
          open({ kind: 'select', id: managedReview.id, endpoint });
          return;
        }
      }
      setHomeScreen('overview');
    };
    let title = t('networkSwitch.title');
    let content: React.ReactNode;
    let reviewHeader: React.ReactNode;
    let reviewFooter: React.ReactNode;
    const backFromReview = () => {
      if (!settings.getSnapshot().busy) dismissPrompt();
    };
    if (homeCrossNetworkReview && prompt?.kind === 'select') {
      const candidates = availableNodes(prompt.id);
      const endpoint = prompt.endpoint;
      const endpointAvailable = candidates.includes(endpoint);
      const network = networkName(prompt.id);
      title = t('networkSwitch.switchTitle', { network });
      reviewHeader = (
        <View style={styles.reviewHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={backFromReview}
            style={styles.action}
          >
            <AppIcon name="arrowLeft" size={20} color={styles.glyph.color} />
          </Pressable>
          <Text ref={reviewTitle} accessibilityRole="header" style={styles.reviewTitle}>{title}</Text>
          <BottomSheetTitleDivider style={styles.reviewDivider} />
        </View>
      );
      content = (
        <View testID="home-network-confirmation" style={styles.reviewContent}>
          <View style={styles.reviewPair}>
            <View style={styles.reviewNetwork}>
              <Text style={styles.status}>{t('networkManage.currentNetwork')}</Text>
              <Text style={styles.homeName}>{networkName(activeId)}</Text>
            </View>
            <AppIcon name="chevronRight" size={18} color={styles.glyph.color} />
            <View style={[styles.reviewNetwork, styles.reviewTarget]}>
              <Text style={styles.status}>{t('networkSwitch.targetNetwork')}</Text>
              <Text style={styles.homeName} accessibilityLabel={`${t('settings.network')}: ${network}`}>{network}</Text>
            </View>
          </View>
          <SelectField
            appearance="form"
            label={t('networkManage.endpoint')}
            value={endpointAvailable ? endpoint : ''}
            placeholder={t('networkSwitch.chooseNode')}
            options={candidates.map(node => ({ label: node, value: node }))}
            disabled={busy || candidates.length === 0}
            onValueChange={node => {
              if (!settings.getSnapshot().busy && candidates.includes(node)) {
                open({ kind: 'select', id: prompt.id, endpoint: node });
              }
            }}
            menuAction={{
              label: t('networkSwitch.manageNodes'),
              onPress: () => {
                if (settings.getSnapshot().busy) return;
                setManagedReview({ id: prompt.id, endpoint });
                dismissPrompt();
              },
            }}
          />
          <Text style={styles.status}>{t('networkSwitch.switchDetail')}</Text>
          {error ? <Text accessibilityRole="alert" style={[styles.status, styles.failed]}>{t(error)}</Text> : null}
        </View>
      );
      reviewFooter = (
        <View style={styles.reviewFooter}>
          <View style={styles.reviewFooterAction}>
            <NativeButton appearance="interface-flow" label={t('networkManage.cancel')} variant="secondary" onPress={dismissPrompt} />
          </View>
          <View style={styles.reviewFooterAction}>
            <NativeButton
              appearance="interface-flow"
              label={t(error ? 'networkSwitch.retrySwitch' : 'networkSwitch.confirmSwitch')}
              loading={busy}
              loadingLabel={t('networkSwitch.checkingNode')}
              disabled={busy || !endpointAvailable}
              onPress={() => { if (endpointAvailable) return confirm(); }}
            />
          </View>
        </View>
      );
    } else if (prompt) {
      const adding = prompt.kind === 'add';
      const editing = prompt.kind === 'edit';
      const switchAfterAdd = prompt.kind === 'added' && prompt.id !== activeId;
      let action: string;
      switch (prompt.kind) {
        case 'add':
          title = t('networkSwitch.addEndpoint');
          action = t('networkManage.add');
          break;
        case 'edit':
          title = t('networkSwitch.editNode');
          action = t('networkSwitch.saveNode');
          break;
        case 'remove':
          title = t('networkSwitch.removeNodeTitle');
          action = t('networkManage.remove');
          break;
        case 'added':
          title = t('networkSwitch.added');
          action = t('networkSwitch.useNow');
          break;
        case 'select':
          title = t('networkSwitch.useNodeTitle');
          action = t('networkManage.select');
          break;
      }
      const unchangedEdit = editing && endpointInput.trim() === prompt.endpoint;
      const emptyInput = (adding || editing) && !endpointInput.trim();
      content = (
        <>
          <View style={styles.homeCard}>
            <Text style={styles.homeName}>{promptNetwork}</Text>
            {adding || editing ? (
              <Field
                label={t('networkManage.endpoint')}
                placeholder="https://"
                value={endpointInput}
                onChangeText={setEndpointInput}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={2048}
                editable={!busy}
              />
            ) : (
              <Text selectable style={styles.endpoint}>{prompt.endpoint}</Text>
            )}
          </View>
          {prompt.kind === 'select' ? (
            <Text style={styles.status}>{t('networkSwitch.useNodeDetail')}</Text>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={[styles.status, styles.failed]}>{t(error)}</Text> : null}
          <NativeButton
            appearance="interface-flow"
            label={busy ? t('networkManage.working') : action}
            disabled={busy || emptyInput || unchangedEdit}
            variant={prompt.kind === 'remove' ? 'danger' : 'primary'}
            onPress={
              adding
                ? () => add(prompt.id)
                : editing
                  ? () => edit(prompt.id, prompt.endpoint)
                  : switchAfterAdd
                    ? () => open({ kind: 'select', id: prompt.id, endpoint: prompt.endpoint })
                    : confirm
            }
          />
          <NativeButton
            appearance="interface-flow"
            label={t(prompt.kind === 'added' ? 'networkSwitch.notNow' : 'networkManage.cancel')}
            variant="quiet"
            onPress={dismissPrompt}
          />
        </>
      );
    } else if (homeScreen === 'manage' || managedReview) {
      title = t('networkSwitch.manageNodes');
      content = (
        <>
          {networks.length > 1 && !managedReview ? (
            <SegmentedControl<NetworkId>
              options={networks.map(({ id }) => ({ value: id, label: networkName(id) }))}
              value={expanded}
              onValueChange={id => {
                setExpanded(id);
                setError(undefined);
              }}
              optionRole="tab"
              disabled={busy}
            />
          ) : null}
          {management ? (
            <>
              <View style={styles.homeNodeList}>
                <View style={styles.nodeListHeader}>
                  <Text ref={homeReturnFocus} accessibilityRole="header" style={styles.nodeListHeading}>
                    {managedReview
                      ? t('networkSwitch.endpoints', { network: networkName(management.id) })
                      : t('networkSwitch.nodesHeading')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('networkManage.add')}
                    accessibilityState={{ disabled: busy || (management.id !== 'stellar-mainnet' && !preferences.developerMode) }}
                    disabled={busy || (management.id !== 'stellar-mainnet' && !preferences.developerMode)}
                    onPress={() => {
                      setEndpointInput('');
                      open({ kind: 'add', id: management.id });
                    }}
                    style={({ pressed }) => [styles.nodeIconAction, pressed && styles.nodeIconPressed]}
                  >
                    <AppIcon name="plus" size={20} color={styles.glyph.color} />
                  </Pressable>
                </View>
                <View style={styles.homeNodeGroup}>{renderNodeRows(management.id, management.endpoint)}</View>
              </View>
            </>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={[styles.status, styles.failed]}>{t(error)}</Text> : null}
          <NativeButton appearance="interface-flow" label={t('common.back')} variant="secondary" onPress={back} disabled={busy} />
        </>
      );
    } else {
      content = (
        <>
          <View testID="home-network-current" style={styles.homeCard}>
            <Text style={styles.status}>{t('networkManage.currentNetwork')}</Text>
            <Text ref={homeReturnFocus} accessibilityRole="header" style={styles.homeName}>{networkName(activeId)}</Text>
            <Text style={styles.endpoint}>{activeEndpoint.replace(/^https:\/\//, '')}</Text>
          </View>
          {target ? (
            <NativeButton
              appearance="interface-flow"
              label={switchLabel(target.id)}
              disabled={busy}
              onPress={() => open({ kind: 'select', ...target })}
            />
          ) : null}
          <NativeButton
            appearance="interface-flow"
            label={t('networkSwitch.manageNodes')}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setExpanded(networks.some(network => network.id === activeId) ? activeId : 'stellar-mainnet');
              setHomeScreen('manage');
            }}
          />
        </>
      );
    }
    return (
      <BottomSheet
        visible
        title={homeCrossNetworkReview ? undefined : title}
        swipeHeader={reviewHeader}
        closeLabel={t(homeCrossNetworkReview || managedReview ? 'common.back' : 'common.close')}
        onClose={homeCrossNetworkReview || (managedReview && prompt) ? backFromReview : managedReview ? back : cancel}
        variant="content"
        avoidAndroidKeyboard
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.homeSheet}>
          <Animated.View style={[styles.homeSheet, { transform: [{ translateX: slide }] }]}>
            <ScrollView
              key={homeCrossNetworkReview ? 'network-review' : prompt?.kind ?? homeScreen}
              contentContainerStyle={styles.homeContent}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              showsVerticalScrollIndicator={false}
            >
              {content}
            </ScrollView>
          </Animated.View>
          {reviewFooter}
        </KeyboardAvoidingView>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet visible title={t('networkSwitch.title')} closeLabel={t('common.close')} onClose={cancel} avoidAndroidKeyboard>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheet}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
            {networks.map(({ id, endpoint }) => {
              const current = preferences.networkId === id;
              const expandedHere = expanded === id || networks.length === 1;
              const expand = () => {
                setExpanded(id);
                setEndpointInput('');
                setError(undefined);
              };
              return (
                <View key={id} style={styles.networkCard}>
                  <View style={[styles.network, expandedHere ? styles.expanded : undefined]}>
                    <View style={[styles.dot, id === 'stellar-mainnet' ? styles.mainnet : styles.testnet]} />
                    <Pressable
                      disabled={busy}
                      onPress={expand}
                      accessibilityRole="button"
                      accessibilityLabel={t(`networkManage.name.${id}`)}
                      accessibilityState={{ disabled: busy, expanded: expandedHere }}
                      style={styles.identity}
                    >
                      <Text style={styles.name}>{t(`networkManage.name.${id}`)}</Text>
                      <Text style={styles.endpoint}>{endpoint.replace(/^https:\/\//, '')}</Text>
                    </Pressable>
                    <Pressable
                      disabled={busy}
                      onPress={() => {
                        expand();
                        if (!current) open({ kind: 'select', id, endpoint });
                      }}
                      accessibilityRole="radio"
                      style={styles.action}
                      accessibilityLabel={`${t('networkSwitch.useNetwork')}: ${t(`networkManage.name.${id}`)}`}
                      accessibilityState={{ checked: current, disabled: busy }}
                    >
                      <NetworkRadio checked={current} />
                    </Pressable>
                  </View>
                  {expandedHere ? (
                    <View style={styles.endpoints}>
                      <View style={styles.endpointHeader}>
                        <Text style={styles.section}>
                          {t('networkSwitch.endpoints', { network: t(`networkManage.name.${id}`) })}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t('networkSwitch.addEndpoint')}
                          accessibilityState={{ disabled: busy }}
                          disabled={busy}
                          onPress={() => {
                            setEndpointInput('');
                            open({ kind: 'add', id });
                          }}
                          style={styles.action}
                        >
                          <AppIcon name="plus" size={18} color={styles.glyph.color} />
                        </Pressable>
                      </View>
                      {renderNodeRows(id, endpoint)}
                    </View>
                  ) : null}
                </View>
              );
            })}
            {error ? (
              <Text accessibilityRole="alert" style={[styles.status, styles.failed]}>
                {t(error)}
              </Text>
            ) : null}
          </ScrollView>
      </KeyboardAvoidingView>
    </BottomSheet>
  );
}

function CurrentNodeStatus({ monitor }: Readonly<{ monitor: NodeHealthMonitor }>) {
  const snapshot = useSyncExternalStore(monitor.subscribe, monitor.getSnapshot);
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const failed = snapshot.phase === 'cooldown' || snapshot.phase === 'wrong-network';
  const tone = snapshot.phase === 'healthy' ? styles.healthy : failed ? styles.failed : undefined;
  return (
    <View>
      <Text accessibilityLiveRegion="polite" style={[styles.status, tone]}>
        {t(`networkHealth.phase.${snapshot.phase}`)}
      </Text>
      {snapshot.phase === 'healthy' ? <Text style={styles.status}>{t('networkHealth.readScope')}</Text> : null}
      {failed ? (
        <NativeButton label={t('networkHealth.retry')} onPress={monitor.retry} size="sm" variant="quiet" />
      ) : null}
    </View>
  );
}
