import { stripAmountPadding } from '@ui/formatDisplayAmount';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import type { RequestPayer, RequestPayerBlockedReason, RequestPayerSelection } from '../../capabilities/request/requestPayers';
import type { RequestPaymentIntent } from '../../capabilities/request/requestUri';
import { useLocalization } from '../../locale';
import { Screen } from '../../ui/components';
import { useThemedStyles } from '../../ui/theme';
import { RequestPayerChoices } from './RequestPayerChoices';
import { maskRequestIssuer } from './RequestFormScreen';
import { createRequestIngressStyles } from './ingressStyles';

export type RequestDeepLinkViewState =
  | (Readonly<{ intent: RequestPaymentIntent }> & Extract<RequestPayerSelection, { kind: 'ready' }>)
  | Readonly<{ kind: 'blocked'; reason: 'invalid' | 'unsupported' | 'network-mismatch' | RequestPayerBlockedReason }>;

type Props = Readonly<{
  state: RequestDeepLinkViewState;
  onClose: () => void;
  onRetry: () => void;
  onContinue: (payer: RequestPayer) => Promise<RequestPayerBlockedReason | undefined>;
}>;

export function RequestDeepLinkScreen({ state, onClose, onContinue, onRetry }: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createRequestIngressStyles);
  const gate = useRef<RequestDeepLinkViewState>(undefined);
  const [pending, setPending] = useState<RequestDeepLinkViewState>();
  const [failure, setFailure] = useState<Readonly<{ state: RequestDeepLinkViewState; reason: RequestPayerBlockedReason }>>();
  const choose = async (payer: RequestPayer) => {
    if (gate.current === state) return;
    gate.current = state;
    setPending(state);
    try {
      const reason = await onContinue(payer);
      if (gate.current === state && reason) setFailure({ state, reason });
    } catch {
      if (gate.current === state) setFailure({ state, reason: 'lookup-failed' });
    } finally {
      if (gate.current === state) {
        gate.current = undefined;
        setPending(undefined);
      }
    }
  };
  const blockedReason = state.kind === 'blocked' ? state.reason : failure?.state === state ? failure.reason : undefined;

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={t('request.deepLink.title')} backLabel={t('request.deepLink.close')} onBack={onClose} close />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {state.kind === 'ready' && !blockedReason ? (
          <ReadyCard state={state} busy={pending === state} onChoose={payer => { void choose(payer); }} />
        ) : blockedReason ? (
          <BlockedCard reason={blockedReason} onRetry={onRetry} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function ReadyCard({ state, busy, onChoose }: Readonly<{
  state: Extract<RequestDeepLinkViewState, { kind: 'ready' }>;
  busy: boolean;
  onChoose: (payer: RequestPayer) => void;
}>) {
  const { intent } = state;
  const { t } = useLocalization();
  const styles = useThemedStyles(createRequestIngressStyles);
  const asset =
    intent.asset.kind === 'native' ? 'XLM' : `${intent.asset.code} · ${maskRequestIssuer(intent.asset.issuer)}`;

  return (
    <View style={styles.resultCard}>
      <Text accessibilityLiveRegion="polite" style={styles.resultTitle}>
        {t('request.deepLink.ready.title')}
      </Text>
      <Text style={styles.resultBody}>{t('request.deepLink.ready.body')}</Text>
      <Detail label={t('request.ingress.accepted.destination')} value={intent.destination} />
      <Detail label={t('request.ingress.accepted.asset')} value={asset} />
      <Detail
        label={t('request.ingress.accepted.amount')}
        value={stripAmountPadding(intent.amount ?? t('request.ingress.accepted.openAmount'))}
      />
      {intent.memo ? <Detail label={t('request.memo')} value={intent.memo.value} /> : null}
      <RequestPayerChoices selection={state} busy={busy} onChoose={onChoose} />
    </View>
  );
}

function BlockedCard({
  reason,
  onRetry,
}: Readonly<{ reason: Extract<RequestDeepLinkViewState, { kind: 'blocked' }>['reason']; onRetry: () => void }>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createRequestIngressStyles);
  return (
    <View style={styles.errorCard}>
      <Text accessibilityLiveRegion="assertive" style={styles.errorTitle}>
        {t('request.deepLink.blocked.title')}
      </Text>
      <Text style={styles.errorBody}>{t(`request.deepLink.blocked.${reason}`)}</Text>
      {reason === 'lookup-failed' || reason === 'account-ineligible' || reason === 'no-account' ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.action}>
          <Text style={styles.actionText}>{t('request.payers.retry')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Detail({ label, value }: Readonly<{ label: string; value: string }>) {
  const styles = useThemedStyles(createRequestIngressStyles);
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text selectable style={styles.detailValue}>
        {value}
      </Text>
    </View>
  );
}
