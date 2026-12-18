import { assessNewProtectionPassphrase } from '../../../capabilities/application-security/newPassphrasePolicy';
import { NewPassphraseGuidance } from '../NewPassphraseGuidance/NewPassphraseGuidance';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import {
  changeWalletPassphrase,
  type RecoveryManagementDependencies,
} from '@capabilities/application-security/recoveryManagement';
import { Button } from '@ui/components';
import { SettingsSubpage } from '../../settings/SettingsSubpage';
import { PassphraseInput, type PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import { createStyles } from './styles';

export function ChangePassphraseScreen({
  dependencies,
  active,
  onBack,
  onChanged,
}: Readonly<{
  dependencies: RecoveryManagementDependencies;
  active: boolean;
  onBack(): void;
  onChanged(): void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const current = useRef<PassphraseInputHandle>(null);
  const next = useRef<PassphraseInputHandle>(null);
  const confirmation = useRef<PassphraseInputHandle>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const foreground = useRef(AppState.currentState == null || AppState.currentState === 'active');
  const committedDependencies = useRef(dependencies);
  const scope = useRef({ active, dependencies });
  scope.current = { active, dependencies };
  const promptEpoch = useRef(0);
  const promptEpochAtRender = promptEpoch.current;
  const pending = useRef<{ dependencies: RecoveryManagementDependencies; shortRiskAccepted: boolean } | undefined>(
    undefined,
  );
  const [currentPresent, setCurrentPresent] = useState(false);
  const { ticket, open, clear: clearAuthorization, owns } = useReviewAuthorization(current, setCurrentPresent);
  const [presence, setPresence] = useState([false, false]);
  const [assessment, setAssessment] = useState(assessNewProtectionPassphrase(''));
  const [shortRiskAccepted, setShortRiskAccepted] = useState(false);
  const [status, setStatus] = useState<'idle' | 'busy' | 'error' | 'incorrect'>('idle');
  const closePrompt = useCallback(() => {
    pending.current = undefined;
    clearAuthorization();
  }, [clearAuthorization]);
  const clear = useCallback(
    (resetState = true) => {
      promptEpoch.current += 1;
      request.current?.abort();
      request.current = undefined;
      closePrompt();
      next.current?.clear();
      confirmation.current?.clear();
      if (resetState) {
        setPresence([false, false]);
        setShortRiskAccepted(false);
        setAssessment(assessNewProtectionPassphrase(''));
        setStatus('idle');
      }
    },
    [closePrompt],
  );
  useEffect(() => {
    if (!active || committedDependencies.current !== dependencies) clear();
    committedDependencies.current = dependencies;
    const subscription = AppState.addEventListener('change', state => {
      foreground.current = state === 'active';
      if (!foreground.current) clear();
    });
    return () => {
      clear(false);
      subscription.remove();
    };
  }, [active, dependencies, clear]);
  const ready = presence.every(Boolean) && !assessment.rejection && (assessment.meetsMinimum || shortRiskAccepted);
  const isActive = () =>
    scope.current.active &&
    scope.current.dependencies === dependencies &&
    foreground.current &&
    (AppState.currentState == null || AppState.currentState === 'active');
  const beginChange = () => {
    if (!isActive() || promptEpochAtRender !== promptEpoch.current || request.current || pending.current || !ready)
      return;
    pending.current = { dependencies, shortRiskAccepted };
    setStatus('idle');
    open();
  };
  const change = async () => {
    const approved = pending.current;
    if (!isActive() || request.current || !owns(ticket) || approved?.dependencies !== dependencies) return;
    const currentPassphrase = current.current?.consume(true);
    if (!currentPassphrase) return;
    const newPassphrase = next.current?.consume(true) ?? '';
    const confirm = confirmation.current?.consume(true) ?? '';
    const owner = new AbortController();
    request.current = owner;
    setStatus('busy');
    try {
      await changeWalletPassphrase(dependencies, {
        currentPassphrase,
        newPassphrase,
        confirmation: confirm,
        signal: owner.signal,
        shortPassphraseRiskAccepted: approved.shortRiskAccepted,
      });
      if (!owner.signal.aborted && isActive() && request.current === owner) {
        clear();
        onChanged();
      }
    } catch (cause) {
      if (!owner.signal.aborted && isActive() && request.current === owner) {
        if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'invalid-passcode') {
          setStatus('incorrect');
        } else {
          clear();
          setStatus('error');
        }
      }
    } finally {
      if (request.current === owner) {
        request.current = undefined;
        if (!owner.signal.aborted) setStatus(s => (s === 'busy' ? 'idle' : s));
      }
    }
  };
  const locked = status === 'busy' || ticket !== undefined;
  return (
    <SettingsSubpage
      title={t('recovery.change')}
      onBack={() => {
        clear();
        onBack();
      }}
    >
      <View style={styles.content}>
        <Text style={styles.body}>{t('recovery.changeNote')}</Text>
        <View style={styles.fieldsCard}>
          {[
            { ref: next, label: 'recovery.new' },
            { ref: confirmation, label: 'recovery.confirm' },
          ].map((field, index) => (
            <View key={field.label} style={styles.field}>
              <Text style={styles.label}>{t(field.label)}</Text>
              <PassphraseInput
                ref={field.ref}
                label={t(field.label)}
                hint={t(index === 0 ? 'accounts.add.newPassphrasePlaceholder' : 'accounts.add.confirmPassphrasePlaceholder')}
                disabled={locked}
                allowVisibilityToggle
                style={styles.input}
                onTextChange={value => {
                  if (pending.current) closePrompt();
                  if (index === 0) {
                    setAssessment(assessNewProtectionPassphrase(value));
                    setShortRiskAccepted(false);
                  }
                }}
                onPresenceChange={value => setPresence(previous => previous.map((p, i) => (i === index ? value : p)))}
              />
            </View>
          ))}
          <NewPassphraseGuidance
            assessment={assessment}
            accepted={shortRiskAccepted}
            disabled={locked}
            onAccept={setShortRiskAccepted}
          />
        </View>
        {status === 'error' ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t('recovery.changeError')}
          </Text>
        ) : null}
        <Button label={t('recovery.change')} disabled={!active || locked || !ready} onPress={beginChange} />
        <Button
          label={t('common.cancel')}
          onPress={() => {
            clear();
            onBack();
          }}
          variant="secondary"
        />
      </View>
      <PassphrasePrompt
        visible={ticket !== undefined}
        active={active}
        verification
        allowVisibilityToggle
        inputRef={current}
        busy={status === 'busy'}
        hasValue={currentPresent}
        onPresenceChange={setCurrentPresent}
        onConfirm={change}
        error={status === 'incorrect' ? t('recovery.currentIncorrect') : undefined}
        onCancel={() => clear()}
        onExpire={() => clear()}
      />
    </SettingsSubpage>
  );
}
