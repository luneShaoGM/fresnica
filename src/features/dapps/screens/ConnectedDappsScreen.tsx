import { compactAccountAvatarSize } from '@ui/components/AccountIdentityCard/styles';
import React, { useMemo, useSyncExternalStore, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

import type { AccountRecord } from '../../../capabilities/account/types';
import type {
  DappGrantScope,
  DappPermissionStore,
  DappReadGrant,
} from '../../../capabilities/dapp-interaction/dappPermissionStore';
import { useLocalization } from '../../../locale';
import { AccountAvatar } from '@features/contacts/AccountAvatar';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { AccountIdentity } from '@ui/components/AccountIdentityCard/AccountIdentity';
import { Button } from '@ui/components/Button/Button';
import { findReviewValueCollisions, ReviewPublicValue } from '@ui/components/ReviewDetails/ReviewDetails';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { Screen } from '../../../ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useThemedStyles } from '../../../ui/theme';

import { uniqueCatalogEntriesByOrigin, type DappCatalogPort } from '@capabilities/dapp-catalog/catalog';
import { DappListRow } from '../DappListRow';
import { createStyles } from './connectedDappsStyles';

type Props = Readonly<{
  permissions: DappPermissionStore;
  // Bound by the route to the active network; this screen cannot fetch the directory.
  catalog?: Pick<DappCatalogPort, 'readCached' | 'publicMedia'>;
  networkId: string;
  accounts: readonly AccountRecord[];
  onBack: () => void;
}>;

export function ConnectedDappsScreen({ permissions, catalog, networkId, accounts, onBack }: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const focused = useIsFocused();
  useSyncExternalStore(permissions.subscribe, permissions.getRevision, permissions.getRevision);
  const [failed, setFailed] = useState(false);
  let grants: readonly DappReadGrant[] = [];
  let loadFailed = false;
  try {
    grants = permissions.list(networkId);
  } catch {
    loadFailed = true;
  }

  const directory = useMemo(() => {
    try {
      const snapshot = focused ? catalog?.readCached?.() : undefined;
      if (snapshot?.kind === 'ready') return uniqueCatalogEntriesByOrigin(snapshot.entries);
    } catch {
      // Display metadata is optional. A failed lookup must not hide grants or prevent revocation.
    }
    return undefined;
  }, [catalog, focused]);
  const sites = new Map<string, DappReadGrant[]>();
  for (const grant of grants) {
    const existing = sites.get(grant.origin);
    if (existing) existing.push(grant);
    else sites.set(grant.origin, [grant]);
  }

  const accountById = new Map(accounts.filter(account => account.networkId === networkId).map(account => [account.id, account]));
  const collisions = findReviewValueCollisions(grants.map(grant => accountById.get(grant.accountId)?.address));
  const disconnectLabel = t('dapps.connected.disconnect');

  const disconnect = (scope: DappGrantScope) => {
    setFailed(false);
    try {
      // The storage write is synchronous; a failure must not show a revoked row.
      permissions.revoke(scope);
    } catch {
      setFailed(true);
    }
  };

  return (
    <Screen contentInset="none" scrollable={false}>
      <CenteredPageHeader title={t('dapps.connected.title')} backLabel={t('common.back')} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.note}>{t('dapps.connected.hint')}</Text>
        {loadFailed ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t('dapps.connected.loadFailed')}
          </Text>
        ) : null}
        {!loadFailed && grants.length === 0 ? <Text style={styles.empty}>{t('dapps.connected.empty')}</Text> : null}
        {Array.from(sites, ([origin, siteGrants], index) => {
          const entry = directory?.get(origin);
          return (
            <DappListRow
              key={JSON.stringify([networkId, origin])}
              entry={entry ?? { id: origin, title: origin, websiteUrl: origin, description: '', category: '' }}
              subtitle={entry && entry.title !== origin ? origin : ''}
              media={entry ? catalog?.publicMedia : undefined}
              loadIcon={!!entry}
              online={false}
              first={index === 0}
              last={index === sites.size - 1}
              styles={styles}
            >
              {siteGrants.map(grant => {
                const account = accountById.get(grant.accountId);
                const name = account?.label.trim();
                const address = account?.address;
                const forceFull = address !== undefined && collisions.has(address);
                const scopeLabel = address ? (forceFull ? address : formatPublicAddress(address)) : grant.accountId;
                return (
                  <View key={grant.accountId} style={styles.connectionRow}>
                    <View style={styles.accountIdentity}>
                      <AccountIdentity
                        address={address ?? grant.accountId}
                        name={name || t('accounts.defaultLabel')}
                        avatar={
                          address
                            ? <AccountAvatar address={address} active={false} size={compactAccountAvatarSize} />
                            : <AccountAvatarImage size={compactAccountAvatarSize} />
                        }
                        addressContent={style => (
                          <ReviewPublicValue
                            value={address ?? grant.accountId}
                            summaryLabel={scopeLabel}
                            forceFull={!address || forceFull}
                            style={style}
                          />
                        )}
                      />
                    </View>
                    <View style={styles.disconnect}>
                      <Button
                        label={disconnectLabel}
                        accessibilityLabel={[disconnectLabel, origin, name, scopeLabel].filter(Boolean).join(', ')}
                        onPress={() => disconnect({ origin, accountId: grant.accountId, networkId: grant.networkId })}
                        variant="ghost"
                        size="compact"
                      />
                    </View>
                  </View>
                );
              })}
            </DappListRow>
          );
        })}
        {failed ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t('dapps.connected.revokeFailed')}
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
