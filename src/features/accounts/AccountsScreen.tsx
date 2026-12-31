import { compactAccountAvatarSize } from '@ui/components/AccountIdentityCard/styles';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { AppIcon } from '@ui/components/AppIcon';
import React, { useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, Text, View } from 'react-native';

import { isAccountReadOnly } from '@capabilities/account/isAccountReadOnly';
import type { AccountMoveDirection } from '@capabilities/account/accountOrder';
import { Screen } from '@ui/components';
import { findReviewValueCollisions } from '@ui/components/ReviewDetails/ReviewDetails';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import type { AccountRecord } from '../../capabilities/account/types';
import { useLocalization } from '../../locale';
import { discreetAccountLabel } from './discreetAccountLabel';
import { PendingBackupBadge } from './PendingBackupBadge';
import { createStyles } from './styles';
import { AccountAvatar } from '../contacts/AccountAvatar';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { useThemedStyles } from '@ui/theme';

type Props = Readonly<{
  accounts: readonly AccountRecord[];
  pendingBackup?: Readonly<{ accountId: string; onOpen: () => void }>;
  deferredBackupAccountIds?: readonly string[];
  active?: boolean;
  isWatchOnlyAccount: (accountId: string) => boolean;
  onOpenAccount: (accountId: string) => void;
  onAddAccount: () => void;
  onMoveAccount: (accountId: string, direction: AccountMoveDirection) => void | Promise<void>;
  onBack: () => void;
}>;

export function AccountsScreen({
  accounts,
  pendingBackup,
  deferredBackupAccountIds,
  active = true,
  isWatchOnlyAccount,
  onOpenAccount,
  onAddAccount,
  onMoveAccount,
  onBack,
}: Props) {
  const { t, displayPreferences } = useLocalization();
  const hideAddresses = displayPreferences?.discreetHome === true;
  const styles = useThemedStyles(createStyles);
  const [movingAccountId, setMovingAccountId] = useState<string | undefined>();
  const [moveError, setMoveError] = useState(false);
  const [sorting, setSorting] = useState(false);

  const rows = accounts.map((account, index) => ({
    account,
    index,
    isReadOnly: isAccountReadOnly(account.identityKind, !isWatchOnlyAccount(account.id)),
    deferredBackup: deferredBackupAccountIds?.includes(account.id),
    backupAction: pendingBackup?.accountId === account.id ? pendingBackup.onOpen : undefined,
  }));
  const collisions = hideAddresses ? new Set<string>() : findReviewValueCollisions(accounts.map(account => account.address));
  // Reorder mode keeps the original positions used by the move controls.
  const groups: { network: string; rows: typeof rows }[] = [];
  for (const row of rows) {
    const network = row.account.networkId;
    const previous = groups[groups.length - 1];
    const group = sorting
      ? (previous?.network === network ? previous : undefined)
      : groups.find(entry => entry.network === network);
    if (group) group.rows.push(row);
    else groups.push({ network, rows: [row] });
  }

  const reorder = async (accountId: string, direction: AccountMoveDirection) => {
    if (movingAccountId !== undefined) return;
    setMovingAccountId(accountId);
    setMoveError(false);
    try {
      await onMoveAccount(accountId, direction);
    } catch {
      setMoveError(true);
      AccessibilityInfo.announceForAccessibility(t('accounts.sort.error'));
    } finally {
      setMovingAccountId(undefined);
    }
  };
  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        compact
        title={t('settings.accounts')}
        backLabel={t('common.back')}
        onBack={onBack}
        actions={[
          ...(accounts.length > 1 ? [{
            label: t(sorting ? 'accounts.sort.done' : 'accounts.sort.open'),
            icon: <AppIcon name={sorting ? 'check' : 'switchAssets'} size={20} />,
            expanded: sorting,
            onPress: () => {
              setSorting(value => !value);
              setMoveError(false);
            },
          }] : []),
          { label: t('accounts.add.title'), icon: <AppIcon name="plus" size={20} />, onPress: onAddAccount },
        ]}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {moveError ? <Text style={styles.sortError}>{t('accounts.sort.error')}</Text> : null}
        {groups.map((group, groupIndex) => {
          const network = group.network === 'stellar-mainnet' || group.network === 'stellar-testnet'
            ? t(`networkManage.name.${group.network}`) : group.network;
          return (
            <View key={`${group.network}:${groupIndex}`} style={styles.accountGroup}>
              <Text accessibilityRole="header" style={styles.networkHeading}>{network}</Text>
              <View style={styles.accountCard}>
                {group.rows.map(({ account, index, isReadOnly, backupAction, deferredBackup }, rowIndex) => {
                  const fullAddress = collisions.has(account.address);
                  const kind = account.identityKind === 'contract' ? t('accounts.select.kind.contract') : undefined;
                  const access = isReadOnly ? t('accounts.access.readOnly') : undefined;
                  const needsBackup = backupAction || deferredBackup;
                  const hidden = account.hidden ? t('accounts.hidden') : undefined;
                  const label = (hideAddresses ? discreetAccountLabel(account) : account.label) || t('accounts.defaultLabel');
                  return (
                    <View key={account.id} style={rowIndex < group.rows.length - 1 ? styles.accountDivider : undefined}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={[
                          label, kind, access, needsBackup ? t('accounts.backup.unverified') : undefined,
                          hidden, !hideAddresses ? account.address : undefined, network,
                        ].filter(Boolean).join(', ')}
                        accessibilityHint={backupAction ? t('accounts.backup.complete') : undefined}
                        disabled={!!backupAction && !active}
                        onPress={backupAction ?? (() => onOpenAccount(account.id))}
                        style={({ pressed }) => [
                          styles.accountHeading, account.hidden && styles.accountCardHidden, pressed && styles.pressed,
                        ]}
                      >
                        <AccountIdentity
                          address={hideAddresses ? '' : account.address}
                          avatar={backupAction || hideAddresses
                            ? <AccountAvatarImage seed={account.address} size={compactAccountAvatarSize} />
                            : <AccountAvatar address={account.address} active={active && !account.hidden} size={compactAccountAvatarSize} />}
                          fullAddress={fullAddress}
                          showAddress={!hideAddresses}
                          name={label}
                          nameAccessory={kind || access || needsBackup || hidden ? (
                            <View style={styles.badges}>
                              {needsBackup ? <PendingBackupBadge /> : null}
                              {[kind, access].filter(Boolean).map(status => (
                                <View key={status} style={styles.accessBadge}>
                                  <Text style={styles.accessBadgeText}>{status}</Text>
                                </View>
                              ))}
                              {hidden ? (
                                <View style={styles.hiddenBadge}>
                                  <Text style={styles.hiddenBadgeText}>{hidden}</Text>
                                </View>
                              ) : null}
                            </View>
                          ) : undefined}
                        />
                        <AppIcon name="chevronRight" size={17} color={styles.accountChevron.color} />
                      </Pressable>
                      {sorting && !backupAction ? (
                        <View style={styles.sortControls}>
                          <Pressable
                            accessibilityLabel={t('accounts.sort.moveUp')}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: movingAccountId !== undefined || index === 0 }}
                            disabled={movingAccountId !== undefined || index === 0}
                            onPress={() => reorder(account.id, 'up')}
                            style={({ pressed }) => [
                              styles.sortButton,
                              movingAccountId !== undefined || index === 0 ? styles.sortButtonDisabled : undefined,
                              pressed ? styles.pressed : undefined,
                            ]}
                          >
                            <Text
                              style={[
                                styles.sortButtonText,
                                movingAccountId !== undefined || index === 0 ? styles.sortButtonTextDisabled : undefined,
                              ]}
                            >
                              {t('accounts.sort.moveUp')}
                            </Text>
                          </Pressable>
                          <Pressable
                            accessibilityLabel={t('accounts.sort.moveDown')}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: movingAccountId !== undefined || index === accounts.length - 1 }}
                            disabled={movingAccountId !== undefined || index === accounts.length - 1}
                            onPress={() => reorder(account.id, 'down')}
                            style={({ pressed }) => [
                              styles.sortButton,
                              movingAccountId !== undefined || index === accounts.length - 1
                                ? styles.sortButtonDisabled
                                : undefined,
                              pressed ? styles.pressed : undefined,
                            ]}
                          >
                            <Text
                              style={[
                                styles.sortButtonText,
                                movingAccountId !== undefined || index === accounts.length - 1
                                  ? styles.sortButtonTextDisabled
                                  : undefined,
                              ]}
                            >
                              {t('accounts.sort.moveDown')}
                            </Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
