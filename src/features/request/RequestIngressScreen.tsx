import { stripAmountPadding } from '@ui/formatDisplayAmount';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import type { RequestCameraPermissionState } from '../../capabilities/request/RequestIngressPort';
import type { RequestScannerViewProps } from '../../capabilities/request/RequestScannerViewPort';
import type { RequestPayer, RequestPayerSelection } from '../../capabilities/request/requestPayers';
import type { RequestPaymentIntent, RequestParseResult } from '../../capabilities/request/requestUri';
import { useLocalization } from '../../locale';
import { Screen } from '../../ui/components';
import { useThemedStyles } from '../../ui/theme';
import type { RequestIngressCarrier, RequestIngressResult } from './requestIngressFlow';
import { maskRequestIssuer } from './RequestFormScreen';
import { createRequestIngressStyles } from './ingressStyles';
import { RequestPayerChoices } from './RequestPayerChoices';

export type RequestIngressPermissionViewState = RequestCameraPermissionState | 'checking' | 'error';
export type RequestIngressPlatformError = 'clipboard' | 'camera' | 'settings' | 'photo' | 'photo-empty';

export type RequestScannerViewComponent = React.ComponentType<RequestScannerViewProps>;

type Props = Readonly<{
  carrier: RequestIngressCarrier;
  generalScan?: boolean;
  result?: RequestIngressResult;
  permissionState?: RequestIngressPermissionViewState;
  platformError?: RequestIngressPlatformError;
  scannerActive: boolean;
  torchEnabled: boolean;
  photoBusy: boolean;
  ScannerView: RequestScannerViewComponent;
  onCode: (value: string) => void;
  onScannerError: () => void;
  onToggleTorch: () => void;
  onPickPhoto: () => void;
  onRetry: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
  onContinue: () => void;
  onChoosePayer: (payer: RequestPayer) => void;
  payerChoices?: Extract<RequestPayerSelection, { kind: 'ready' }>;
  continueBusy: boolean;
  continueError?: string;
}>;

export function RequestIngressScreen(props: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createRequestIngressStyles);
  const title = props.generalScan
    ? t('actions.scan')
    : props.carrier === 'paste'
      ? t('request.ingress.title.paste')
      : t('request.ingress.title.scan');

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={title} backLabel={t('request.ingress.close')} onBack={props.onClose} close />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {props.result ? (
          <IngressResultCard
            carrier={props.carrier}
            parsed={props.result.result}
            onRetry={props.onRetry}
            onContinue={props.onContinue}
            onChoosePayer={props.onChoosePayer}
            payerChoices={props.payerChoices}
            continueBusy={props.continueBusy}
            continueError={props.continueError}
          />
        ) : props.platformError ? (
          <IngressPlatformErrorCard
            error={props.platformError}
            onRetry={props.onRetry}
            onOpenSettings={props.onOpenSettings}
            onPickPhoto={props.carrier === 'scan' ? props.onPickPhoto : undefined}
            photoBusy={props.photoBusy}
          />
        ) : props.carrier === 'scan' ? (
          <ScannerState {...props} />
        ) : (
          <View style={styles.center}>
            <Text accessibilityLiveRegion="polite" style={styles.body}>
              {t('request.ingress.paste.loading')}
            </Text>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

function ScannerState(props: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createRequestIngressStyles);
  const permission = props.permissionState ?? 'checking';

  if (permission === 'granted') {
    const ScannerView = props.ScannerView;
    return (
      <>
        <Text style={styles.purpose}>
          {t(props.generalScan ? 'actions.scanPurpose' : 'request.ingress.scan.purpose')}
        </Text>
        <View accessibilityLabel={t('request.ingress.scan.camera')} style={styles.scannerFrame}>
          <ScannerView
            active={props.scannerActive}
            onCode={props.onCode}
            onError={props.onScannerError}
            torchEnabled={props.torchEnabled}
          />
        </View>
        <View style={styles.scannerControls}>
          <IngressAction
            label={props.torchEnabled ? t('request.ingress.scan.torchOff') : t('request.ingress.scan.torchOn')}
            onPress={props.onToggleTorch}
          />
          <PhotoAction {...props} />
        </View>
      </>
    );
  }

  if (permission === 'checking') {
    return (
      <View style={styles.center}>
        <StatusCard
          title={t('request.ingress.permission.checking')}
          body={t(props.generalScan ? 'actions.scanPurpose' : 'request.ingress.scan.purpose')}
        />
        <PhotoAction {...props} />
      </View>
    );
  }

  const detail = permissionMessage(permission, t);
  return (
    <View style={styles.center}>
      <View style={styles.statusCard}>
        <Text accessibilityLiveRegion="assertive" style={styles.statusTitle}>
          {detail.title}
        </Text>
        <Text style={styles.resultBody}>{detail.body}</Text>
      </View>
      <View style={styles.actions}>
        {(permission === 'denied' || permission === 'blocked' || permission === 'error') && (
          <IngressAction label={t('request.ingress.retry')} disabled={props.photoBusy} onPress={props.onRetry} />
        )}
        <PhotoAction {...props} />
        {permission === 'blocked' ? (
          <IngressAction label={t('request.ingress.permission.settings')} onPress={props.onOpenSettings} secondary />
        ) : null}
      </View>
    </View>
  );
}

function IngressResultCard({
  carrier,
  parsed,
  onRetry,
  onContinue,
  onChoosePayer,
  payerChoices,
  continueBusy,
  continueError,
}: Readonly<{
  carrier: RequestIngressCarrier;
  parsed: RequestParseResult;
  onRetry: () => void;
  onContinue: () => void;
  onChoosePayer: (payer: RequestPayer) => void;
  payerChoices?: Extract<RequestPayerSelection, { kind: 'ready' }>;
  continueBusy: boolean;
  continueError?: string;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createRequestIngressStyles);

  if (parsed.status === 'accepted') {
    return (
      <View style={styles.resultCard}>
        <Text accessibilityLiveRegion="polite" style={styles.resultTitle}>
          {t('request.ingress.accepted.title')}
        </Text>
        <Text style={styles.resultBody}>
          {t('request.ingress.accepted.body', { carrier: t(`request.ingress.carrier.${carrier}`) })}
        </Text>
        <IntentDetails intent={parsed.intent} />
        {continueError ? (
          <Text accessibilityLiveRegion="assertive" style={styles.errorBody}>
            {continueError}
          </Text>
        ) : null}
        {payerChoices ? <RequestPayerChoices selection={payerChoices} busy={continueBusy} onChoose={onChoosePayer} /> : null}
        <View style={styles.actions}>
          {!payerChoices ? (
            <IngressAction label={t(continueError ? 'request.payers.retry' : 'request.continueToSend')} disabled={continueBusy} onPress={onContinue} />
          ) : null}
          <IngressAction label={t('request.ingress.retry')} disabled={continueBusy} onPress={onRetry} />
        </View>
      </View>
    );
  }

  const message = parseFailureMessage(parsed, t);
  return (
    <View style={styles.errorCard}>
      <Text accessibilityLiveRegion="assertive" style={styles.errorTitle}>
        {message.title}
      </Text>
      <Text style={styles.errorBody}>{message.body}</Text>
      <View style={styles.actions}>
        <IngressAction label={t('request.ingress.retry')} onPress={onRetry} />
      </View>
    </View>
  );
}

function IntentDetails({ intent }: Readonly<{ intent: RequestPaymentIntent }>) {
  const { t } = useLocalization();
  const asset =
    intent.asset.kind === 'native' ? 'XLM' : `${intent.asset.code} · ${maskRequestIssuer(intent.asset.issuer)}`;

  return (
    <>
      <Detail label={t('request.ingress.accepted.destination')} value={intent.destination} />
      <Detail label={t('request.ingress.accepted.asset')} value={asset} />
      <Detail
        label={t('request.ingress.accepted.amount')}
        value={stripAmountPadding(intent.amount ?? t('request.ingress.accepted.openAmount'))}
      />
      {intent.memo ? <Detail label={t('request.memo')} value={intent.memo.value} /> : null}
    </>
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

function PhotoAction(props: Props) {
  const { t } = useLocalization();
  return (
    <IngressAction
      disabled={props.photoBusy}
      label={t('request.ingress.scan.photo')}
      onPress={props.onPickPhoto}
      secondary
    />
  );
}

function IngressPlatformErrorCard({
  error,
  onRetry,
  onOpenSettings,
  onPickPhoto,
  photoBusy,
}: Readonly<{
  error: RequestIngressPlatformError;
  onRetry: () => void;
  onOpenSettings: () => void;
  onPickPhoto?: () => void;
  photoBusy: boolean;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createRequestIngressStyles);
  const title = t('request.ingress.platformError.title');
  const body = t(`request.ingress.platformError.${error}`);
  return (
    <View style={styles.errorCard}>
      <Text accessibilityLiveRegion="assertive" style={styles.errorTitle}>
        {title}
      </Text>
      <Text style={styles.errorBody}>{body}</Text>
      <View style={styles.actions}>
        <IngressAction label={t('request.ingress.retry')} disabled={photoBusy} onPress={onRetry} />
        {onPickPhoto ? (
          <IngressAction disabled={photoBusy} label={t('request.ingress.scan.photo')} onPress={onPickPhoto} secondary />
        ) : null}
        {error === 'settings' ? (
          <IngressAction label={t('request.ingress.permission.settings')} onPress={onOpenSettings} secondary />
        ) : null}
      </View>
    </View>
  );
}

function StatusCard({ title, body }: Readonly<{ title: string; body: string }>) {
  const styles = useThemedStyles(createRequestIngressStyles);
  return (
    <View style={styles.statusCard}>
      <Text accessibilityLiveRegion="polite" style={styles.statusTitle}>
        {title}
      </Text>
      <Text style={styles.resultBody}>{body}</Text>
    </View>
  );
}

function IngressAction({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: Readonly<{ label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }>) {
  const styles = useThemedStyles(createRequestIngressStyles);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        secondary ? styles.secondaryAction : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <Text style={[styles.actionText, secondary ? styles.secondaryActionText : undefined]}>{label}</Text>
    </Pressable>
  );
}

function permissionMessage(
  permission: Exclude<RequestIngressPermissionViewState, 'granted' | 'checking'>,
  t: (key: string) => string,
): Readonly<{ title: string; body: string }> {
  switch (permission) {
    case 'denied':
      return { title: t('request.ingress.permission.denied.title'), body: t('request.ingress.permission.denied.body') };
    case 'blocked':
      return {
        title: t('request.ingress.permission.blocked.title'),
        body: t('request.ingress.permission.blocked.body'),
      };
    case 'unavailable':
      return {
        title: t('request.ingress.permission.unavailable.title'),
        body: t('request.ingress.permission.unavailable.body'),
      };
    case 'error':
      return { title: t('request.ingress.permission.error.title'), body: t('request.ingress.permission.error.body') };
  }
}

function parseFailureMessage(
  parsed: Exclude<RequestParseResult, { status: 'accepted' }>,
  t: (key: string) => string,
): Readonly<{ title: string; body: string }> {
  if (parsed.status === 'unsupported') {
    return { title: t('request.ingress.unsupported.title'), body: t('request.ingress.unsupported.body') };
  }
  if (parsed.reason === 'sensitive-input') {
    return { title: t('request.ingress.rejected.title'), body: t('request.ingress.rejected.sensitive') };
  }
  if (parsed.reason === 'network-mismatch') {
    return { title: t('request.ingress.rejected.title'), body: t('request.ingress.rejected.network') };
  }
  return { title: t('request.ingress.rejected.title'), body: t('request.ingress.rejected.invalid') };
}
