import React, { useEffect, useRef, useState } from 'react';
import type { AccountRecord } from '@capabilities/account/types';
import { transactionExplorerUrl } from '@capabilities/network/transactionExplorer';
import { Screen, TransactionResult, type TransactionResultAction, type TransactionResultDetail, type TransactionResultTone } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useLocalization } from '../../locale';
import type { PaymentReview } from '@capabilities/payment/buildPaymentReview';
import { ReviewAssetSummary } from '../assets/ReviewAssetSummary';
import { CopyAddressButton } from '../accounts/CopyAddressButton';
import { reviewedSendAmount } from './sendAmountDisplay';
import type { SendSubmissionResult } from './sendProductFlow';

export type SendTerminalResult = Exclude<SendSubmissionResult, { status: 'passphrase-required' }>;

type Props = Readonly<{
  recipientCard?: React.ReactNode;
  payment?: Pick<PaymentReview, 'amount' | 'asset'>;
  result: SendTerminalResult;
  enteredAmount?: string;
  onDone: () => void;
  account?: AccountRecord;
  captureSession?: () => () => boolean;
  copyPublicText?: (value: string) => Promise<void>;
  openExternalUrl?: (url: string) => Promise<void>;
}>;

export function SendResultScreen({
  result,
  enteredAmount,
  payment,
  onDone,
  recipientCard,
  account,
  captureSession,
  copyPublicText,
  openExternalUrl,
}: Props) {
  const { t } = useLocalization();
  const [output, setOutput] = useState<'idle' | 'busy' | 'failed'>('idle');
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
  if (hash) details.push({
    label: t('send.result.hash'),
    value: hash,
    ...(copyPublicText && captureSession ? {
      valueContent: <CopyAddressButton key={hash} address={hash} kind="transaction-hash" fullHash
        copyPublicText={async () => {
          const current = captureSession();
          if (!mounted.current || !current()) throw new Error('result-session-retired');
          await copyPublicText(hash);
          if (!mounted.current || !current()) throw new Error('result-session-retired');
        }} />,
    } : {}),
  });
  if (result.status === 'submitted') {
    if (result.ledger !== undefined) details.push({ label: t('send.result.ledger'), value: String(result.ledger) });
  }
  if (result.status === 'rejected' && result.resultCode)
    details.push({ label: t('send.result.code'), value: result.resultCode });
  if (result.status === 'authorization-blocked') details.push({ label: t('swap.result.reason'), value: result.reason });
  const tone: TransactionResultTone =
    result.status === 'submitted' ? 'success' : result.status === 'uncertain' ? 'unverified' : 'failed';
  const runOutput = async (action: () => Promise<void>) => {
    if (locked.current || !mounted.current || !captureSession) return;
    const current = captureSession();
    if (!current()) return;
    locked.current = true;
    setOutput('busy');
    try {
      await action();
      if (mounted.current && current()) setOutput('idle');
    } catch {
      if (mounted.current && current()) setOutput('failed');
    } finally {
      locked.current = false;
      // Retired output must not leave a surviving result page permanently busy.
      if (mounted.current && !current()) setOutput('idle');
    }
  };
  const submitted = result.status === 'submitted';
  const explorerActions: TransactionResultAction[] = explorer && openExternalUrl && captureSession ? [{
    label: t('activity.detail.explorer.open'),
    disabled: output === 'busy',
    onPress: () => runOutput(() => openExternalUrl(explorer)),
  }] : [];
  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader title={t('send.result.pageTitle')} backLabel={t('common.back')} onBack={onDone}
        iconStyle="lucide" contentAligned />
      <TransactionResult
        tone={tone}
        layout="inline-status"
        summary={
          result.status === 'submitted' && payment ? (
            <ReviewAssetSummary amount={reviewedSendAmount(payment.amount, enteredAmount)} asset={payment.asset} active={false} layout="centered" />
          ) : undefined
        }
        title={t(`send.result.${result.status}.title`)}
        subtitle={t(`send.result.${result.status}.description`)}
        details={submitted ? [] : details}
        notice={output === 'failed' ? t('swap.result.outputError') : undefined}
        actions={explorerActions}
        disclosure={submitted ? { details, actions: [] } : undefined}
        primaryAction={{ label: t('send.navigation.done'), onPress: onDone }}
      >
        {recipientCard}
      </TransactionResult>
    </Screen>
  );
}
