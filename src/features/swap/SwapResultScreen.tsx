import React, { useEffect, useRef, useState } from 'react';
import type { AccountRecord } from '@capabilities/account/types';
import { transactionExplorerUrl } from '@capabilities/network/transactionExplorer';
import type { PreparedPathPaymentReview } from '@capabilities/path-payment/types';
import { SwapAmountsSummary } from './SwapAmountsSummary';
import type { SubmitReviewedTransactionResult } from '@capabilities/transaction/submitReviewedTransaction';
import { TransactionResult, type TransactionResultDetail, type TransactionResultTone } from '@ui/components';
import { useLocalization } from '../../locale';

export type SwapTerminalResult = Exclude<SubmitReviewedTransactionResult, { status: 'passphrase-required' }>;
const tones: Record<SwapTerminalResult['status'], TransactionResultTone> = {
  submitted: 'success',
  uncertain: 'unverified',
  rejected: 'failed',
  'authorization-blocked': 'failed',
  'unsupported-signer': 'failed',
};
type Props = React.PropsWithChildren<
  Readonly<{
    account: AccountRecord;
    result: SwapTerminalResult;
    review?: PreparedPathPaymentReview;
    captureSession: () => () => boolean;
    copyPublicText: (value: string) => Promise<void>;
    openExternalUrl: (url: string) => Promise<void>;
    onDone: () => void;
  }>
>;

export function SwapResultScreen({
  account,
  result,
  review,
  captureSession,
  copyPublicText,
  openExternalUrl,
  onDone,
  children,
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
  const explorer = hash ? transactionExplorerUrl(account.networkId, hash) : undefined;
  const details: TransactionResultDetail[] = [];
  if (hash) details.push({ label: t('activity.detail.transactionHash'), value: hash, stacked: true });
  if (result.status === 'submitted') {
    if (result.ledger !== undefined) details.push({ label: t('swap.history.ledger'), value: String(result.ledger) });
    details.push({ label: t('swap.execution.authorization'), value: result.authorization });
  }
  if (result.status === 'rejected' && result.resultCode)
    details.push({ label: t('swap.result.code'), value: result.resultCode });
  if (result.status === 'authorization-blocked') details.push({ label: t('swap.result.reason'), value: result.reason });

  const runOutput = async (action: () => Promise<void>, next: 'idle' | 'copied') => {
    if (locked.current || !mounted.current) return;
    const current = captureSession();
    if (!current()) return;
    locked.current = true;
    setOutput('busy');
    try {
      await action();
      if (mounted.current && current()) setOutput(next);
    } catch {
      if (mounted.current && current()) setOutput('failed');
    } finally {
      locked.current = false;
      if (mounted.current && !current()) setOutput('idle');
    }
  };

  const copy = hash
    ? [
        {
          label: t(output === 'copied' ? 'swap.result.copiedHash' : 'swap.result.copyHash'),
          disabled: output === 'busy',
          onPress: () => {
            void runOutput(() => copyPublicText(hash), 'copied');
          },
        },
      ]
    : [];
  const open = explorer
    ? [
        {
          label: t('activity.detail.explorer.open'),
          disabled: output === 'busy',
          onPress: () => {
            void runOutput(() => openExternalUrl(explorer), 'idle');
          },
        },
      ]
    : [];
  const submitted = result.status === 'submitted';
  return (
    <TransactionResult
      layout="inline-status"
      detailPage
      summary={submitted && review ? <SwapAmountsSummary review={review} active={false} quoted /> : undefined}
      tone={tones[result.status]}
      title={t('swap.result.' + result.status)}
      subtitle={submitted ? undefined : t('swap.result.description.' + result.status)}
      details={submitted ? [] : details}
      disclosure={submitted ? { label: t('review.details'), details, actions: [...copy, ...open] } : undefined}
      notice={output === 'failed' ? t('swap.result.outputError') : undefined}
      actions={submitted ? [] : [...copy, ...open]}
      primaryAction={{ label: t('swap.preview.done'), onPress: onDone }}
    >
      {children}
    </TransactionResult>
  );
}
