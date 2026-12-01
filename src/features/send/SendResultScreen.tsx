import React, { useEffect, useRef, useState } from 'react';
import type { AccountRecord } from '@capabilities/account/types';
import { transactionExplorerUrl } from '@capabilities/network/transactionExplorer';
import { Screen, TransactionResult, type TransactionResultDetail, type TransactionResultTone } from '@ui/components';
import { useLocalization } from '../../locale';
import type { SendSubmissionResult } from './sendProductFlow';

export type SendTerminalResult = Exclude<SendSubmissionResult, { status: 'passphrase-required' }>;

type Props = Readonly<{
  recipientCard?: React.ReactNode;
  result: SendTerminalResult;
  onDone: () => void;
  account?: AccountRecord;
  captureSession?: () => () => boolean;
  copyPublicText?: (value: string) => Promise<void>;
  openExternalUrl?: (url: string) => Promise<void>;
}>;

export function SendResultScreen({
  result,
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
  if (hash) details.push({ label: t('send.result.hash'), value: hash });
  if (result.status === 'submitted') {
    if (result.ledger !== undefined) details.push({ label: t('send.result.ledger'), value: String(result.ledger) });
    details.push({ label: t('swap.execution.authorization'), value: result.authorization });
  }
  if (result.status === 'rejected' && result.resultCode)
    details.push({ label: t('send.result.code'), value: result.resultCode });
  if (result.status === 'authorization-blocked') details.push({ label: t('swap.result.reason'), value: result.reason });
  const tone: TransactionResultTone =
    result.status === 'submitted' ? 'success' : result.status === 'uncertain' ? 'unverified' : 'failed';
  const runOutput = async (action: () => Promise<void>, next: 'idle' | 'copied') => {
    if (locked.current || !mounted.current || !captureSession) return;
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
      // Retired output must not leave a surviving result page permanently busy.
      if (mounted.current && !current()) setOutput('idle');
    }
  };
  return (
    <Screen scrollable={false} contentInset="none">
      <TransactionResult
        tone={tone}
        title={t(`send.result.${result.status}.title`)}
        subtitle={t(`send.result.${result.status}.description`)}
        details={details}
        notice={output === 'failed' ? t('swap.result.outputError') : undefined}
        actions={[
          ...(hash && copyPublicText && captureSession
            ? [
                {
                  label: t(output === 'copied' ? 'swap.result.copiedHash' : 'swap.result.copyHash'),
                  disabled: output === 'busy',
                  onPress: () => runOutput(() => copyPublicText(hash), 'copied'),
                },
              ]
            : []),
          ...(explorer && openExternalUrl && captureSession
            ? [
                {
                  label: t('activity.detail.explorer.open'),
                  disabled: output === 'busy',
                  onPress: () => runOutput(() => openExternalUrl(explorer), 'idle'),
                },
              ]
            : []),
        ]}
        primaryAction={{ label: t('send.navigation.done'), onPress: onDone }}
      >
        {recipientCard}
      </TransactionResult>
    </Screen>
  );
}
