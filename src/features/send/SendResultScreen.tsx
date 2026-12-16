import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import type { AccountRecord } from '@capabilities/account/types';
import { transactionExplorerUrl } from '@capabilities/network/transactionExplorer';
import { Screen, TransactionResult, type TransactionResultAction, type TransactionResultDetail, type TransactionResultTone } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useLocalization } from '../../locale';
import type { PaymentReview } from '@capabilities/payment/buildPaymentReview';
import { ReviewAssetSummary } from '../assets/ReviewAssetSummary';
import { stripAmountPadding } from '@ui/formatDisplayAmount';
import type { SendSubmissionResult } from './sendProductFlow';

export type SendTerminalResult = Exclude<SendSubmissionResult, { status: 'passphrase-required' }>;

type Props = Readonly<{
  recipientCard?: React.ReactNode;
  payment?: Pick<PaymentReview, 'amount' | 'asset'>;
  result: SendTerminalResult;
  onDone: () => void;
  account?: AccountRecord;
  captureSession?: () => () => boolean;
  copyPublicText?: (value: string) => Promise<void>;
  openExternalUrl?: (url: string) => Promise<void>;
}>;

export function SendResultScreen({
  result,
  payment,
  onDone,
  recipientCard,
  account,
  captureSession,
  copyPublicText,
  openExternalUrl,
}: Props) {
  const { t } = useLocalization();
  const [output, setOutput] = useState<'idle' | 'busy' | 'copied' | 'failed'>('idle');
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const hash = 'hash' in result ? result.hash : 'transactionHash' in result ? result.transactionHash : undefined;
  const explorer = hash && account ? transactionExplorerUrl(account.networkId, hash) : undefined;
  const details: TransactionResultDetail[] = [];
  if (hash) details.push({ label: t('activity.detail.transactionHash'), value: hash, stacked: true });
  if (result.status === 'submitted') {
    if (result.ledger !== undefined) details.push({ label: t('send.result.ledger'), value: String(result.ledger) });
  }
  if (result.status === 'rejected' && result.resultCode)
    details.push({ label: t('send.result.code'), value: result.resultCode });
  if (result.status === 'authorization-blocked') details.push({ label: t('swap.result.reason'), value: result.reason });
  const tone: TransactionResultTone =
    result.status === 'submitted' ? 'success' : result.status === 'uncertain' ? 'unverified' : 'failed';
  const runOutput = async (action: () => Promise<void>, next: 'idle' | 'copied' = 'idle') => {
    if (locked.current || !mounted.current || !captureSession) return;
    const current = captureSession();
    if (!current()) return;
    locked.current = true;
    setOutput('busy');
    try {
      await action();
      if (mounted.current && current()) {
        setOutput(next);
        if (next === 'copied' && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(t('activity.detail.hashCopy.success'));
      }
    } catch {
      if (mounted.current && current()) setOutput('failed');
    } finally {
      locked.current = false;
      // Retired output must not leave a surviving result page permanently busy.
      if (mounted.current && !current()) setOutput('idle');
    }
  };
  const submitted = result.status === 'submitted';
  const actions: TransactionResultAction[] = [];
  if (hash && copyPublicText && captureSession) actions.push({
    label: t(output === 'copied' ? 'swap.result.copiedHash' : 'activity.detail.hashCopy.action'),
    disabled: output === 'busy',
    onPress: () => runOutput(() => copyPublicText(hash), 'copied'),
  });
  if (explorer && openExternalUrl && captureSession) actions.push({
    label: t('activity.detail.explorer.open'),
    disabled: output === 'busy',
    onPress: () => runOutput(() => openExternalUrl(explorer)),
  });
  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={t('send.result.pageTitle')} backLabel={t('common.back')} onBack={onDone}
        iconStyle="lucide" contentAligned />
      <TransactionResult
        tone={tone}
        layout="inline-status"
        detailPage
        summary={
          result.status === 'submitted' && payment ? (
            <ReviewAssetSummary amount={stripAmountPadding(payment.amount)} asset={payment.asset} active={false} layout="centered" />
          ) : undefined
        }
        title={t(`send.result.${result.status}.title`)}
        subtitle={submitted ? undefined : t(`send.result.${result.status}.description`)}
        details={submitted ? [] : details}
        notice={output === 'failed' ? t('swap.result.outputError') : undefined}
        actions={submitted ? [] : actions}
        disclosure={submitted ? { label: t('review.details'), details, actions } : undefined}
        primaryAction={{ label: t('send.navigation.done'), onPress: onDone }}
      >
        {recipientCard}
      </TransactionResult>
    </Screen>
  );
}
