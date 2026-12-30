import React, { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import type { NodeTestResult } from '@capabilities/network/createNetworkSettings';
import type { NodeHealthMonitor, NodeHealthSnapshot } from '@capabilities/network/NodeHealthMonitor';
import { useThemedStyles } from '@ui/theme';
import { AppIcon } from '@ui/components/AppIcon';
import { NativeButton } from '@ui/components/NativeButton';
import { AnchoredActionMenu, type AnchoredAction } from '@ui/components/SelectField/AnchoredActionMenu';
import { SelectPopup } from '@ui/components/SelectField/SelectOverlay';
import { useLocalization } from '../../locale';
import { NetworkRadio } from './NetworkRadio';
import { createStyles } from './NetworkNodeRow.styles';

export type NetworkNodeRowProps = Readonly<{
  scopeKey: string;
  endpoint: string;
  preset: boolean;
  selected: boolean;
  current: boolean;
  busy: boolean;
  onSelect?: () => void;
  selectDisabled?: boolean;
  onRefresh: () => void | Promise<unknown>;
  lastTest?: NodeTestResult;
  monitor?: NodeHealthMonitor;
  menuActions?: readonly AnchoredAction[];
  last?: boolean;
  highlighted?: boolean;
}>;

const noSubscription = () => () => undefined;
const noSnapshot = () => undefined;
const retryable = (live?: NodeHealthSnapshot) => live?.phase === 'cooldown' || live?.phase === 'wrong-network';
export function nodeHealthGlyph(test?: NodeTestResult, live?: NodeHealthSnapshot) {
  // A successful old probe must not hide a failed live connection, or vice versa.
  if (retryable(live) || (test && test.status !== 'reachable')) return 'warning';
  if (live && live.phase !== 'healthy') return 'clock';
  if (live?.phase === 'healthy' || test?.status === 'reachable') return 'check';
  return undefined;
}

/** One presentation for all node lists; owners still supply exact selection and mutation guards. */
export function NetworkNodeRow({
  scopeKey, endpoint, preset, selected, current, busy, onSelect, selectDisabled = false,
  onRefresh, lastTest, monitor, menuActions = [], last = false, highlighted = false,
}: NetworkNodeRowProps) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const currentMonitor = current ? monitor : undefined;
  const snapshot = useSyncExternalStore(currentMonitor?.subscribe ?? noSubscription, currentMonitor?.getSnapshot ?? noSnapshot);
  const live = snapshot?.endpoint === endpoint ? snapshot : undefined;
  const glyph = nodeHealthGlyph(lastTest, live);
  const failure = retryable(live) ? live?.failure : undefined;
  const failureLabel = failure === 'timeout' || failure === 'rate-limited' || failure === 'unavailable' || failure === 'protocol'
    ? t('networkHealth.failure.' + failure) : undefined;
  const identityHint = [preset && t('networkManage.presetNode'), selected && t('networkManage.defaultNode'),
    current && t('networkHealth.currentNode')].filter(Boolean).join(' · ');
  const liveLabel = live ? t('networkHealth.phase.' + live.phase) : undefined;
  const testLabel = lastTest ? t('networkManage.test.' + lastTest.status) + ' · ' + new Date(lastTest.checkedAt).toLocaleTimeString() : undefined;
  const healthHint = [liveLabel, failureLabel, testLabel, glyph && t('networkManage.connectionDetailsHint')].filter(Boolean).join(' · ');

  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const preferred = useRef<React.ComponentRef<typeof View>>(null);
  const [details, setDetails] = useState(false);
  const generation = useRef(0);
  const open = useRef(false);
  const mounted = useRef(true);
  const active = useRef({ scopeKey, busy, glyph, live, currentMonitor });
  active.current = { scopeKey, busy, glyph, live, currentMonitor };
  const session = generation.current;
  const retire = useCallback(() => {
    ++generation.current;
    open.current = false;
  }, []);
  const close = useCallback(() => {
    retire();
    setDetails(false);
  }, [retire]);
  const hasEvidence = !!glyph;
  useLayoutEffect(() => { close(); }, [close, scopeKey, busy, hasEvidence]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; retire(); };
  }, [retire]);
  const showDetails = () => {
    const latest = active.current;
    if (!mounted.current || latest.scopeKey !== scopeKey || latest.busy || !latest.glyph ||
        (AppState.currentState != null && AppState.currentState !== 'active')) return;
    ++generation.current;
    open.current = true;
    setDetails(true);
  };
  const retry = () => {
    const latest = active.current;
    if (!mounted.current || !open.current || generation.current !== session || latest.scopeKey !== scopeKey ||
        latest.busy || latest.currentMonitor !== currentMonitor || latest.live?.generation !== live?.generation ||
        !retryable(latest.live) ||
        (AppState.currentState != null && AppState.currentState !== 'active')) return;
    close();
    latest.currentMonitor?.retry();
  };
  // Failure details remain directly discoverable through More, including when a
  // built-in node has no edit/remove commands. No mutation is available there.
  const actions: readonly AnchoredAction[] = glyph === 'warning' ? [
    { id: 'health-details', label: t('networkManage.connectionDetails'), accessibilityLabel: t('networkManage.connectionDetails') + ': ' + endpoint,
      icon: 'info', onPress: showDetails }, ...menuActions,
  ] : menuActions;

  return (
    <View style={[styles.row, highlighted && styles.highlighted, last && styles.last]}>
      <View style={[styles.identity, onSelect && styles.identityWithSelection]}>
        {onSelect ? (
          <Pressable accessibilityRole="radio" accessibilityLabel={t('networkManage.select') + ': ' + endpoint}
            accessibilityHint={identityHint || undefined}
            accessibilityState={{ checked: selected, disabled: busy || selectDisabled }}
            disabled={busy || selectDisabled} onPress={() => { if (!busy && !selectDisabled) onSelect(); }}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <NetworkRadio checked={selected} />
          </Pressable>
        ) : null}
        <View style={styles.copy}>
          <Text selectable accessibilityLabel={endpoint} accessibilityHint={identityHint || undefined}
            style={styles.endpoint}>{endpoint}</Text>
          {(!onSelect && selected) || (current && !selected) ? (
            <View style={styles.identityBadge}>
              <Text style={styles.badge}>{t(current && !selected ? 'networkHealth.currentNode' : 'networkSwitch.defaultBadge')}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        <Pressable ref={anchor} collapsable={false} accessibilityRole="button"
          accessibilityLabel={t('networkManage.test') + ': ' + endpoint}
          accessibilityHint={healthHint || t('networkSwitch.notTested')} accessibilityState={{ disabled: busy, expanded: details && !!glyph }}
          accessibilityActions={glyph ? [{ name: 'showDetails', label: t('networkManage.connectionDetails') }] : undefined}
          onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'showDetails') showDetails(); }}
          onLongPress={glyph ? showDetails : undefined}
          disabled={busy} onPress={() => { if (!busy) return onRefresh(); }}
          style={({ pressed }) => [styles.action, busy && styles.disabled, pressed && styles.pressed]}>
          <AppIcon name="refresh" size={18} color={styles.glyph.color} />
          {glyph ? (
            <View accessible={false} pointerEvents="none" style={styles.healthBadge}>
              <AppIcon name={glyph} size={13}
                color={glyph === 'warning' ? styles.failed.color : glyph === 'check' ? styles.healthy.color : styles.glyph.color} />
            </View>
          ) : null}
        </Pressable>
        {details && glyph && !busy ? (
          <SelectPopup anchor={anchor} preferredOption={preferred} compact
            desiredHeight={retryable(live) ? 380 : 220} dismiss={close}>
            <View style={styles.diagnostics}>
              <Text accessibilityRole="header" style={styles.diagnosticTitle}>{t('networkManage.connectionDetails')}</Text>
              {liveLabel ? <Text accessibilityLiveRegion="polite" style={styles.diagnosticText}>{liveLabel}</Text> : null}
              {failureLabel ? <Text style={styles.diagnosticText}>{failureLabel}</Text> : null}
              {testLabel ? <Text style={styles.diagnosticText}>{testLabel}</Text> : null}
              <Text style={styles.diagnosticText}>{t('networkHealth.readScope')}</Text>
              {retryable(live) ? (
                <>
                  <Text style={styles.diagnosticText}>{t('networkHealth.retryPolicy')}</Text>
                  <NativeButton label={t('networkHealth.retry')} size="sm" variant="quiet" onPress={retry} />
                </>
              ) : null}
            </View>
          </SelectPopup>
        ) : null}
        {actions.length ? (
          <AnchoredActionMenu scopeKey={scopeKey} label={t('networkManage.moreOptions', { endpoint })}
            disabled={busy} actions={actions} />
        ) : null}
      </View>
    </View>
  );
}
