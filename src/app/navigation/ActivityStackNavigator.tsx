import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import type { AccountRecord } from '@capabilities/account/types';
import { transactionExplorerUrl } from '@capabilities/network/transactionExplorer';
import { ActivityScreen } from '@features/activity/ActivityScreen';
import { activityLocalSubmission, isLocalSubmissionId } from '@features/activity/activityLocalSubmission';
import type { PendingSubmissionRecord } from '@capabilities/transaction/pendingSubmission';
import { Screen, StateView } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useLocalization } from '../../locale';
import { OperationDetailsScreen, type ActivityDetailListSeed } from '@features/activity/OperationDetailsScreen';
import { useContactList } from '@features/contacts/useContactList';
import { activityIdentityNames } from './activityIdentityNames';
import { ReactNativeRequestQrScannerView } from '@platform/system/RequestQrScannerView';
import { reactNativeRequestIngress } from '@platform/system/requestIngress';

import type { AppServices } from '../createAppServices';
import { resolveVisibleAccount } from './accountSelection';
import { activityHistoryPartitionKey } from './activityHistoryPartition';
import type { ActivityStackParamList } from './navigationTypes';
import { useScopedCameraIngress, type CameraPermissionScope } from './cameraPermissionResume';

const Stack = createNativeStackNavigator<ActivityStackParamList>();
const activityContactScanner = { ScannerView: ReactNativeRequestQrScannerView, ingress: reactNativeRequestIngress };

type Props = Readonly<{
  accounts: readonly AccountRecord[];
  selectedAccountId: string;
  services: AppServices;
}>;

export function ActivityStackNavigator({ accounts, selectedAccountId, services }: Props) {
  const account = resolveVisibleAccount(accounts, selectedAccountId);
  const { contacts } = useContactList(services.contacts);
  const identityNames = useMemo(
    () => activityIdentityNames(accounts, contacts, account.networkId, services.assetCatalog),
    [accounts, contacts, account.networkId, services.assetCatalog],
  );
  const readRuntime = useSyncExternalStore(
    services.ledgerReadRuntime.subscribe,
    services.ledgerReadRuntime.getSnapshot,
    services.ledgerReadRuntime.getSnapshot,
  );
  const invalidationRevision = useSyncExternalStore(
    services.ledgerReadInvalidation.subscribe,
    () => services.ledgerReadInvalidation.getRevision(account.networkId, account.id),
    () => 0,
  );

  const partitionKey = activityHistoryPartitionKey(account);
  const listSeed = useRef<ActivityDetailListSeed | undefined>(undefined);
  const retryNode = useCallback(() => {
    const node = services.nodeReadSession;
    if (node && node.getSnapshot().phase !== 'healthy') {
      node.retry();
      if (node.getSnapshot().phase === 'checking') return false;
    }
    return true;
  }, [services.nodeReadSession]);
  const [local, setLocal] = useState<Readonly<{ partition: string; service: AppServices['activitySubmissions']; records: readonly PendingSubmissionRecord[] }>>();
  useEffect(() => {
    const service = services.activitySubmissions;
    if (!service) return;
    let current = true;
    const reload = () => {
      if (!current) return;
      try {
        setLocal({ partition: partitionKey, service, records: service.read(account) });
      } catch {
        setLocal({ partition: partitionKey, service, records: [] });
      }
    };
    let unsubscribe = () => {};
    try {
      unsubscribe = service.subscribe(account, reload);
    } catch {
      // The read-only journal does not block the chain Activity surface.
    }
    reload();
    return () => { current = false; unsubscribe(); };
  }, [account, partitionKey, services.activitySubmissions]);
  const records = local && local.partition === partitionKey && local.service === services.activitySubmissions ? local.records : [];
  const refreshDiagnostic = useCallback((reason: string, mode: string) => {
    const node = services.nodeReadSession?.getSnapshot();
    const details = { reason, mode, networkId: account.networkId, phase: node?.phase, failure: node?.failure };
    services.diagnostics?.warn('activity-refresh-read', { details });
  }, [services, account.networkId]);
  const detailDiagnostic = useCallback((reason: string) => refreshDiagnostic(reason, 'detail'), [refreshDiagnostic]);


  return (
      <Stack.Navigator key={partitionKey} initialRouteName="activity" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="activity">
          {({ navigation }) => (
            <ActivityRoute
              foreground={readRuntime.foreground}
              identityNames={identityNames}
              account={account}
              dependencies={services.history}
              claimables={services.claimables}
              localSubmissions={records}
              onOpenOperation={(operationId, entry) => {
                listSeed.current = entry && entry.id === operationId && !isLocalSubmissionId(operationId)
                  ? { networkId: account.networkId, accountAddress: account.address, accountId: account.id, entry }
                  : undefined;
                navigation.navigate('operation-details', { accountId: account.id, operationId });
              }}
              onManualRefresh={async () => {
                if (!retryNode()) return false;
                await services.transactionRecovery.reconcile('manual-refresh');
                return undefined;
              }}
              onRefreshDiagnostic={refreshDiagnostic}
              invalidationRevision={invalidationRevision}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="operation-details">
          {({ navigation, route }) => {
            const localId = isLocalSubmissionId(route.params.operationId);
            const localSubmission = localId && route.params.accountId === account.id ? records.map(record => activityLocalSubmission(account, record))
              .find(row => row?.entry.id === route.params.operationId) : undefined;
            if (localId && !localSubmission) return <MissingLocalSubmission onBack={() => navigation.goBack()} />;
            return <OperationDetailsRoute
              foreground={readRuntime.foreground}
              account={requireAccount(accounts, route.params.accountId)}
              accounts={accounts}
              dependencies={services.history}
              contacts={services.contacts}
              selectedAccountId={account.id}
              operationId={route.params.operationId}
              initialListEntry={route.params.accountId === account.id &&
                listSeed.current?.accountId === account.id && listSeed.current.networkId === account.networkId &&
                listSeed.current.accountAddress === account.address && listSeed.current.entry.id === route.params.operationId
                ? listSeed.current : undefined}
              onRetryNode={retryNode}
              onRefreshDiagnostic={detailDiagnostic}
              localSwap={localSubmission}
              onRefreshLocal={localSubmission ? async () => {
                const results = await services.transactionRecovery.reconcile('manual-refresh');
                if (results.some(result => result.transactionHash === localSubmission.entry.transactionHash && result.status === 'check-failed'))
                  throw new Error('local-submission-check-failed');
              } : undefined}
              invalidationRevision={invalidationRevision}
              onBack={() => navigation.goBack()}
              openExternalUrl={services.externalUrl.open}
              copyPublicText={services.copyPublicText}
              projectExplorerUrl={transactionHash => transactionExplorerUrl(account.networkId, transactionHash)}
            />;
          }}
        </Stack.Screen>
      </Stack.Navigator>
  );
}

function MissingLocalSubmission({ onBack }: Readonly<{ onBack: () => void }>) {
  const { t } = useLocalization();
  return <Screen><CenteredPageHeader title={t('review.details')} backLabel={t('common.back')} onBack={onBack} />
    <StateView kind="empty" title={t('activity.detail.notFoundTitle')} message={t('activity.detail.notFoundMessage')} />
  </Screen>;
}

function ActivityRoute({
  foreground,
  ...props
}: Omit<React.ComponentProps<typeof ActivityScreen>, 'active'> & { foreground: boolean }) {
  const focused = useIsFocused();
  return <ActivityScreen {...props} active={focused && foreground} />;
}

function OperationDetailsRoute({
  foreground,
  selectedAccountId,
  ...props
}: Omit<React.ComponentProps<typeof OperationDetailsScreen>, 'active' | 'scanner'> &
  { foreground: boolean; selectedAccountId: string }) {
  const focused = useIsFocused();
  const { id, address, networkId } = props.account;
  const { operationId } = props;
  const scope = useMemo((): CameraPermissionScope | undefined => id === selectedAccountId ? {
    kind: 'activity-contact', accountId: id, accountAddress: address, selectedAccountId, networkId, operationId,
  } : undefined, [id, address, networkId, selectedAccountId, operationId]);
  const ingress = useScopedCameraIngress(activityContactScanner.ingress, scope);
  const scanner = useMemo(() => ingress ? { ...activityContactScanner, ingress } : activityContactScanner, [ingress]);
  return <OperationDetailsScreen {...props} scanner={scanner} active={focused && foreground} />;
}

function requireAccount(accounts: readonly AccountRecord[], accountId: string): AccountRecord {
  const account = accounts.find(candidate => candidate.id === accountId);
  if (!account) {
    throw new Error('account-not-found');
  }
  return account;
}
