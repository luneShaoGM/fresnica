import React from 'react';
import { Pressable, Text } from 'react-native';

import type { RequestPayer, RequestPayerSelection } from '../../capabilities/request/requestPayers';
import { useLocalization } from '../../locale';
import { useThemedStyles } from '../../ui/theme';
import { createRequestIngressStyles } from './ingressStyles';

export function RequestPayerChoices({
  selection,
  busy,
  onChoose,
}: Readonly<{
  selection: Extract<RequestPayerSelection, { kind: 'ready' }>;
  busy: boolean;
  onChoose: (payer: RequestPayer) => void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createRequestIngressStyles);
  return (
    <>
      <Text accessibilityRole="header" style={styles.resultTitle}>{t('request.payers.title')}</Text>
      <Text style={styles.resultBody}>{t('request.payers.body')}</Text>
      {selection.incomplete ? <Text style={styles.errorBody}>{t('request.payers.incomplete')}</Text> : null}
      {selection.payers.map(payer => (
        <Pressable
          key={payer.id}
          accessibilityRole="button"
          accessibilityLabel={`${payer.label} · ${payer.address}`}
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => onChoose(payer)}
          style={[styles.action, styles.secondaryAction, busy && styles.pressed]}
        >
          <Text style={[styles.actionText, styles.secondaryActionText]}>{payer.label}</Text>
          <Text style={[styles.actionText, styles.secondaryActionText]}>{payer.address}</Text>
        </Pressable>
      ))}
    </>
  );
}
