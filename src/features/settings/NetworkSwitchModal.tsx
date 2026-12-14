import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import type { NodeHealthMonitor } from '@capabilities/network/NodeHealthMonitor';
import {
  isNodeAvailable,
  NETWORKS,
  normalizeHorizonEndpoint,
  type NetworkId,
} from '@capabilities/network/networkPreferences';
import { NetworkRadio } from './NetworkRadio';
import { AppIcon } from '@ui/components/AppIcon';
import { AppModal, Field } from '@ui/components';
import { BottomSheet } from '@ui/components/BottomSheet';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { networkSettingsError } from './NetworkManagement';
import { NetworkNodeConfirmationDialog } from './NetworkNodeConfirmationDialog';
import { createStyles } from './NetworkSwitchModal.styles';

type Prompt =
  | { kind: 'select' | 'remove' | 'added'; id: NetworkId; endpoint: string }
  | { kind: 'add'; id: NetworkId };

export function NetworkSwitchModal({
  settings,
  monitor,
  onClose,
  onSelectNode,
  onRemoveNode,
}: Readonly<{
  settings: NetworkSettings;
  monitor?: NodeHealthMonitor;
  onClose: () => void;
  onSelectNode?: NetworkSettings['selectNode'];
  onRemoveNode?: NetworkSettings['removeNode'];
  onOpenDeveloperMode?: () => void;
}>) {
  const { preferences, busy, interruption, tests } = useSyncExternalStore(settings.subscribe, settings.getSnapshot);
  const [expanded, setExpanded] = useState<NetworkId>(preferences.networkId);
  const [prompt, setPrompt] = useState<Prompt>();
  const [endpointInput, setEndpointInput] = useState('');
  const [error, setError] = useState<string>();
  const epoch = useRef(0);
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
  const originalInterruption = useRef(interruption);
  useEffect(() => {
    if (interruption !== originalInterruption.current) onClose();
  }, [interruption, onClose]);
  const open = (next: Prompt) => {
    Keyboard.dismiss();
    setError(undefined);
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
    if (busy) cancel();
    else {
      setPrompt(undefined);
      setError(undefined);
    }
  };
  const confirm = async () => {
    if (!prompt || prompt.kind === 'add' || busy) return;
    const { id, endpoint, kind } = prompt;
    if (kind === 'remove') {
      await run(
        () => (onRemoveNode ?? settings.removeNode)(id, endpoint),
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
        open({ kind: 'added', id, endpoint });
      },
    );
  };
  const promptNetwork = prompt ? t(`networkManage.name.${prompt.id}`) : '';
  const networks = (Object.keys(NETWORKS) as NetworkId[])
    .filter(id => id === 'stellar-mainnet' || preferences.developerMode)
    .map(id => {
      const saved = preferences.endpoints[id];
      // A hidden custom default must not hide the policy-allowed built-in network.
      const endpoint = isNodeAvailable(preferences, id, saved) ? saved : NETWORKS[id].horizonUrl;
      return { id, endpoint };
    });

  if (prompt?.kind === 'add') return (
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
  if (prompt?.kind === 'select') {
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
  if (prompt) {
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
              const nodes = [NETWORKS[id].horizonUrl, ...preferences.customNodes[id]];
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
                      {nodes.map((node, index) => {
                        const selected = node === endpoint;
                        const active = current && selected;
                        const builtin = node === NETWORKS[id].horizonUrl;
                        const result = tests[JSON.stringify([id, node])];
                        const select = () => {
                          if (!active) open({ kind: 'select', id, endpoint: node });
                        };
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
                      })}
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
