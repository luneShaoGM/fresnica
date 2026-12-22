import React, { useMemo, useSyncExternalStore } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import type { AccountRecord } from '@capabilities/account/types';
import { transactionExplorerUrl } from '@capabilities/network/transactionExplorer';
import { ActivityScreen } from '@features/activity/ActivityScreen';
import { OperationDetailsScreen } from '@features/activity/OperationDetailsScreen';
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
              onOpenOperation={operationId =>
                navigation.navigate('operation-details', { accountId: account.id, operationId })
              }
              onManualRefresh={() => services.transactionRecovery.reconcile('manual-refresh')}
              invalidationRevision={invalidationRevision}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="operation-details">
          {({ navigation, route }) => (
            <OperationDetailsRoute
              foreground={readRuntime.foreground}
              account={requireAccount(accounts, route.params.accountId)}
              accounts={accounts}
              dependencies={services.history}
              contacts={services.contacts}
              selectedAccountId={account.id}
              operationId={route.params.operationId}
              invalidationRevision={invalidationRevision}
              onBack={() => navigation.goBack()}
              openExternalUrl={services.externalUrl.open}
              copyPublicText={services.copyPublicText}
              projectExplorerUrl={transactionHash => transactionExplorerUrl(account.networkId, transactionHash)}
            />
          )}
        </Stack.Screen>
      </Stack.Navigator>
  );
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
