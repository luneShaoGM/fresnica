import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import { isNodeAvailable, NETWORKS, type NetworkId } from '@capabilities/network/networkPreferences';
import { AppModal } from '@ui/components';
import { BottomSheet } from '@ui/components/BottomSheet';
import { AppIcon } from '@ui/components/AppIcon';
import { SettingsToggleRow } from './SettingsToggleRow';
import { NetworkRadio } from './NetworkRadio';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { createStyles } from './NetworkSettingsScreen.styles';
import type { NodeHealthMonitor } from '@capabilities/network/NodeHealthMonitor';
import { NetworkNodeHealth } from './NetworkNodeHealth';
import { NetworkNodeConfirmationDialog } from './NetworkNodeConfirmationDialog';
import { NetworkNodeEditor } from './NetworkNodeEditor';
import { createStyles as createDialogStyles } from './NetworkNodeConfirmationDialog.styles';

type Prompt =
  | { kind: 'enable' | 'disable' }
  | { kind: 'add'; id: NetworkId }
  | { kind: 'select' | 'remove'; id: NetworkId; endpoint: string };
const safeErrors = new Set([
  'protected-signer-required',
  'authorization-context-changed',
  'operation-cancelled',
  'developer-mode-required',
  'duplicate-node',
  'node-limit',
  'wrong-network',
  'node-unavailable',
  'built-in-node',
  'selected-node-protected',
  'network-session-busy',
  'pending-backup',
  'pending-submission',
  'invalid-endpoint',
]);
export function networkSettingsError(error: unknown): string {
  return error instanceof Error && safeErrors.has(error.message)
    ? `networkManage.error.${error.message}`
    : 'networkManage.error.failed';
}

export function NetworkManagement({
  settings,
  section = 'all',
  monitor,
}: Readonly<{ settings: NetworkSettings; section?: 'all' | 'developer-mode' | 'nodes'; monitor?: NodeHealthMonitor }>) {
  const snapshot = useSyncExternalStore(settings.subscribe, settings.getSnapshot);
  const { preferences, busy } = snapshot;
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const dialog = useThemedStyles(createDialogStyles);
  const [prompt, setPrompt] = useState<Prompt>();
  const [endpoint, setEndpoint] = useState('');
  const [error, setError] = useState<string>();
  const mounted = useRef(true);
  const epoch = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      epoch.current += 1;
    };
  }, []);
  useEffect(() => {
    epoch.current += 1;
    setPrompt(undefined);
    setEndpoint('');
  }, [snapshot.interruption]);
  useFocusEffect(
    useCallback(
      () => () => {
        epoch.current += 1;
        settings.cancel();
        setPrompt(undefined);
        setError(undefined);
      },
      [settings],
    ),
  );
  const cancel = () => {
    epoch.current += 1;
    settings.cancel();
    setPrompt(undefined);
    setEndpoint('');
    setError(undefined);
  };
  const open = (next: Prompt) => {
    epoch.current += 1;
    setError(undefined);
    setEndpoint('');
    setPrompt(next);
  };
  const run = async (action: () => Promise<unknown>) => {
    const owner = ++epoch.current;
    setError(undefined);
    try {
      await action();
      if (mounted.current && owner === epoch.current) {
        setPrompt(undefined);
        setEndpoint('');
      }
    } catch (failure) {
      if (mounted.current && owner === epoch.current) setError(networkSettingsError(failure));
    }
  };
  const confirm = async () => {
    if (!prompt || busy) return;
    await run(() => {
      switch (prompt.kind) {
        case 'enable':
          return settings.enableDeveloperMode();
        case 'disable':
          return settings.disableDeveloperMode();
        case 'add':
          return settings.addNode(prompt.id, endpoint);
        case 'select':
          return settings.selectNode(prompt.id, prompt.endpoint);
        case 'remove':
          return settings.removeNode(prompt.id, prompt.endpoint);
      }
    });
  };
  return (
    <View
      style={section === 'developer-mode' ? undefined : styles.nodeList}
      testID="network-management"
    >
      {section !== 'developer-mode' ? (
        <View style={styles.listNotice}>
          <Text style={styles.noticeText}>
            {t(preferences.selectionConfirmed ? 'networkManage.partitionNotice' : 'networkManage.initialChoice')}
          </Text>
        </View>
      ) : null}
      {section !== 'nodes' ? (
        <SettingsToggleRow
          title={t('settings.developerMode')}
          subtitle={section === 'all' ? t(preferences.developerMode ? 'networkManage.developerOn' : 'networkManage.developerOff') : undefined}
          disabled={busy}
          value={preferences.developerMode}
          last={!preferences.developerMode || section === 'all'}
          onValueChange={() => open({ kind: preferences.developerMode ? 'disable' : 'enable' })}
        />
      ) : null}
      {section !== 'developer-mode'
        ? (Object.keys(NETWORKS) as NetworkId[])
            .filter(id => isNodeAvailable(preferences, id, NETWORKS[id].horizonUrl))
            .map(id => (
              <View key={id} style={styles.nodeCard}>
                <View style={styles.listSectionHeader}>
                  <View
                    style={[styles.listNetworkDot, id === 'stellar-mainnet' ? styles.mainnetDot : styles.testnetDot]}
                  />
                  <Text style={[styles.nodeTitle, styles.flex]}>
                    {t(`networkManage.name.${id}`)}
                  </Text>
                  {preferences.networkId === id ? <Text style={styles.noticeText}>{t('networkManage.currentNetwork')}</Text> : null}
                  {id === 'stellar-mainnet' || preferences.developerMode ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('networkManage.add')}
                      accessibilityState={{ disabled: busy }}
                      disabled={busy}
                      onPress={() => open({ kind: 'add', id })}
                      style={styles.nodeIconButton}
                    >
                      <AppIcon name="plus" size={18} color={styles.nodeIcon.color} />
                    </Pressable>
                  ) : null}
                </View>
                {[
                  NETWORKS[id].horizonUrl,
                  ...(id === 'stellar-mainnet' || preferences.developerMode ? preferences.customNodes[id] : []),
                ].map(
                  (node, index, nodes) => {
                    const selected = preferences.endpoints[id] === node;
                    const current = preferences.networkId === id && selected && preferences.selectionConfirmed;
                    const health = snapshot.tests[JSON.stringify([id, node])];
                    return (
                      <View key={node} style={[styles.listNode, current && styles.listSelected, index === nodes.length - 1 && styles.lastRow]}>
                        <View style={styles.listNodeText}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={node}
                            disabled={busy}
                            accessibilityState={{ disabled: busy }}
                            onPress={() => {
                              if (!current) open({ kind: 'select', id, endpoint: node });
                            }}
                            style={styles.listNodeIdentity}
                          >
                            <Text style={styles.nodeEndpoint}>{node}</Text>
                            <View style={styles.nodeMeta}>
                              <Text style={styles.noticeText}>
                                {t(node === NETWORKS[id].horizonUrl ? 'networkManage.defaultNode' : 'networkManage.customNode')}
                              </Text>
                              {current ? <Text style={styles.currentNodeBadge}>{t('networkHealth.currentNode')}</Text> : null}
                            </View>
                          </Pressable>
                          {current && monitor ? <NetworkNodeHealth monitor={monitor} compact /> : null}
                          {health ? (
                            <Text accessibilityLiveRegion="polite" style={styles.noticeText}>
                              {t(`networkManage.test.${health.status}`)} ·{' '}
                              {new Date(health.checkedAt).toLocaleTimeString()}
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.listNodeActions}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${t('networkManage.test')}: ${node}`}
                            accessibilityState={{ disabled: busy }}
                            disabled={busy}
                            onPress={() => run(() => settings.testNode(id, node))}
                            style={styles.nodeIconButton}
                          >
                            <AppIcon name="refresh" size={18} color={styles.nodeIcon.color} />
                          </Pressable>
                          {node !== NETWORKS[id].horizonUrl ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`${t('networkManage.remove')}: ${node}`}
                              accessibilityState={{ disabled: busy }}
                              disabled={busy}
                              onPress={() => open({ kind: 'remove', id, endpoint: node })}
                              style={styles.nodeIconButton}
                            >
                              <AppIcon name="trash" size={18} color={styles.removeIcon.color} />
                            </Pressable>
                          ) : null}
                          <Pressable
                            accessibilityRole="radio"
                            accessibilityLabel={`${t('networkManage.select')}: ${node}`}
                            accessibilityState={{ checked: selected, disabled: busy }}
                            disabled={busy}
                            onPress={() => {
                              if (!current) open({ kind: 'select', id, endpoint: node });
                            }}
                            style={styles.nodeIconButton}
                          >
                            <NetworkRadio checked={selected} />
                          </Pressable>
                        </View>
                      </View>
                    );
                  },
                )}
                {id === 'stellar-testnet' && !preferences.developerMode && preferences.retainedTestnet ? (
                  <Text style={[styles.noticeText, styles.retainedNotice]}>{t('networkManage.retainedTestnet')}</Text>
                ) : null}
              </View>
            ))
        : null}
      {prompt?.kind === 'select' ? (
        <NetworkNodeConfirmationDialog
          networkId={prompt.id}
          endpoint={prompt.endpoint}
          switchingNetwork={preferences.networkId !== prompt.id}
          busy={busy}
          error={error}
          onCancel={cancel}
          onConfirm={confirm}
        />
      ) : prompt?.kind === 'add' ? (
        <BottomSheet visible variant="content" title={t('networkSwitch.addEndpoint')} closeLabel={t('networkManage.cancel')}
          avoidAndroidKeyboard keyboardBackFirst onClose={cancel}>
          <NetworkNodeEditor network={t(`networkManage.name.${prompt.id}`)} endpoint={endpoint} onChangeEndpoint={setEndpoint}
            busy={busy} submitLabel={t('networkManage.add')} onSubmit={confirm} onCancel={cancel}
            notice={t('networkManage.prompt.add')} error={error ? t(error) : undefined} />
        </BottomSheet>
      ) : prompt ? (
        <AppModal visible compactDialog scrollable onRequestClose={cancel} closeLabel={t('networkManage.cancel')}>
          <Text accessibilityRole="header" style={dialog.title}>{t(`networkManage.${prompt.kind}`)}</Text>
          {'id' in prompt ? (
            <View style={dialog.target}>
              <Text style={dialog.network}>{t(`networkManage.name.${prompt.id}`)}</Text>
              {'endpoint' in prompt ? <Text selectable style={dialog.endpoint}>{prompt.endpoint}</Text> : null}
            </View>
          ) : null}
          <Text style={dialog.detail}>{t(`networkManage.prompt.${prompt.kind}`)}</Text>
          {error ? <Text accessibilityRole="alert" style={dialog.error}>{t(error)}</Text> : null}
          <View style={dialog.actions}>
            <View style={dialog.action}>
              <NativeButton appearance="interface-flow" label={t('networkManage.cancel')} onPress={cancel} variant="quiet" />
            </View>
            <View style={dialog.action}>
              <NativeButton
                appearance="interface-flow"
                label={t(busy ? 'networkManage.working' : prompt.kind === 'remove' ? 'networkManage.remove' : 'networkManage.confirm')}
                disabled={busy}
                variant={prompt.kind === 'remove' ? 'danger' : 'primary'}
                onPress={confirm}
              />
            </View>
          </View>
        </AppModal>
      ) : null}
      {error && !prompt ? (
        <Text accessibilityRole="alert" style={styles.noticeText}>
          {t(error)}
        </Text>
      ) : null}
    </View>
  );
}
