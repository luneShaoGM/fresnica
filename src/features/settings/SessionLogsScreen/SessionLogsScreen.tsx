import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { AppIcon } from '@ui/components/AppIcon';
import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
import { ListRow } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import { SettingsSubpage } from '../SettingsSubpage';
import { createStyles } from '../SettingsAdvanced.styles';
export type SessionLogSource = Readonly<{ exportSession(): string; clear(): void }>;
export function SessionLogsScreen({
  source,
  sessionId,
  settings,
  share,
  active,
  onBack,
}: Readonly<{
  source: SessionLogSource;
  sessionId?: string;
  settings: NetworkSettings;
  share(text: string): Promise<void>;
  active: boolean;
  onBack(): void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const network = useSyncExternalStore(settings.subscribe, settings.getSnapshot);
  const enabled = active && network.preferences.developerMode;
  const [text, setText] = useState<string>();
  const [error, setError] = useState(false);
  const [sharing, setSharing] = useState(false);
  const generation = useRef(0);
  const shareFlight = useRef(false);
  const refresh = () => {
    try {
      setText(source.exportSession());
      setError(false);
    } catch {
      setText(undefined);
      setError(true);
    }
  };
  useEffect(() => {
    generation.current += 1;
    if (enabled) {
      try {
        setText(source.exportSession());
        setError(false);
      } catch {
        setText(undefined);
        setError(true);
      }
    } else setText(undefined);
    return () => {
      generation.current += 1;
    };
  }, [enabled, source]);
  const exportLogs = async () => {
    if (!enabled || shareFlight.current) return;
    shareFlight.current = true;
    const epoch = generation.current;
    setSharing(true);
    setError(false);
    try {
      const data = source.exportSession();
      if (!settings.getSnapshot().preferences.developerMode) return;
      await share(data);
    } catch {
      if (generation.current === epoch) setError(true);
    } finally {
      shareFlight.current = false;
      if (generation.current === epoch) setSharing(false);
    }
  };
  return (
    <SettingsSubpage
      title={t('settings.sessionLogs')}
      onBack={onBack}
      action={enabled ? { label: t('preferences.refresh'), icon: <AppIcon name="refresh" size={20} />, onPress: refresh } : undefined}
    >
      {enabled ? (
        <>
          <Text style={styles.note}>{t('preferences.logsNote')}</Text>
          {sessionId ? (
            <View style={styles.card}>
              <ListRow appearance="settings" wrapSubtitle last title={t('preferences.sessionId')} subtitle={sessionId} />
            </View>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{t('preferences.logsError')}</Text> : null}
          {text !== undefined ? <Text selectable style={styles.code}>{text}</Text> : null}
          <View style={styles.actions}>
            <View style={styles.action}>
              <NativeButton appearance="interface-flow" label={t('preferences.export')} icon={<AppIcon name="share" size={16} />} loading={sharing} disabled={sharing} onPress={exportLogs} variant="secondary" />
            </View>
            <View style={styles.action}>
              <NativeButton
                appearance="interface-flow"
                disabled={sharing}
                label={t('preferences.clear')}
                onPress={() => {
                  try {
                    source.clear();
                    refresh();
                  } catch {
                    setError(true);
                  }
                }}
                icon={<AppIcon name="trash" size={16} color={styles.error.color} />}
                variant="danger-outline"
              />
            </View>
          </View>
        </>
      ) : (
        <Text style={styles.note}>{t('preferences.logsDisabled')}</Text>
      )}
    </SettingsSubpage>
  );
}
