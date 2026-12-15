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
import { CopyAddressButton } from './CopyAddressButton';
import { PendingBackupBadge } from './PendingBackupBadge';
import { createStyles } from './styles';
import { AccountAvatar } from '../contacts/AccountAvatar';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { useThemedStyles } from '@ui/theme';

type Props = Readonly<{
  accounts: readonly AccountRecord[];
  copyPublicText: (text: string) => Promise<void>;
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
  copyPublicText,
  pendingBackup,
  deferredBackupAccountIds,
  active = true,
  isWatchOnlyAccount,
  onOpenAccount,
  onAddAccount,
  onMoveAccount,
  onBack,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [movingAccountId, setMovingAccountId] = useState<string | undefined>();
  const [moveError, setMoveError] = useState(false);
  const [sorting, setSorting] = useState(false);

  const rows = accounts.map(account => ({
    account,
    isReadOnly: isAccountReadOnly(account.identityKind, !isWatchOnlyAccount(account.id)),
    deferredBackup: deferredBackupAccountIds?.includes(account.id),
    backupAction: pendingBackup?.accountId === account.id ? pendingBackup.onOpen : undefined,
  }));
  const collisions = findReviewValueCollisions(accounts.map(account => account.address));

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
        {rows.map(({ account, isReadOnly, backupAction, deferredBackup }, index) => {
          const fullAddress = collisions.has(account.address);
          const kind = account.identityKind === 'contract' ? t('accounts.select.kind.contract') : undefined;
          const access = isReadOnly ? t('accounts.access.readOnly') : undefined;
          const identity = backupAction || deferredBackup
            ? t('accounts.backup.unverified')
            : kind ?? access ?? t('accounts.select.kind.classic');
          const hidden = account.hidden ? t('accounts.hidden') : undefined;
          const testnet = account.networkId === 'stellar-testnet' ? t('networkManage.name.stellar-testnet') : undefined;
          const label = account.label || t('accounts.defaultLabel');
          return (
            <View key={account.id} style={styles.accountGroup}>
              <View style={[styles.accountCard, account.hidden && styles.accountCardHidden]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={[
                    label, identity, kind && !backupAction ? access : undefined, hidden, account.address, testnet,
                  ].filter(Boolean).join(', ')}
                  accessibilityHint={backupAction ? t('accounts.backup.complete') : undefined}
                  disabled={!!backupAction && !active}
                  onPress={backupAction ?? (() => onOpenAccount(account.id))}
                  style={({ pressed }) => [styles.accountHeading, pressed && styles.pressed]}
                >
                  <AccountIdentity
                    address={account.address}
                    avatar={backupAction
                      ? <AccountAvatarImage seed={account.address} size={38} />
                      : <AccountAvatar address={account.address} active={active && !account.hidden} size={38} />}
                    showAddress={!!backupAction}
                    fullAddress={fullAddress}
                    name={label}
                    nameAccessory={(
                      <View style={styles.badges}>
                        {backupAction || deferredBackup ? (
                          <PendingBackupBadge />
                        ) : (
                          <View style={styles.accessBadge}>
                            <Text style={styles.accessBadgeText}>{identity}</Text>
                          </View>
                        )}
                        {!backupAction && kind && access ? (
                          <View style={styles.accessBadge}>
                            <Text style={styles.accessBadgeText}>{access}</Text>
                          </View>
                        ) : null}
                        {hidden ? (
                          <View style={styles.hiddenBadge}>
                            <Text style={styles.hiddenBadgeText}>{hidden}</Text>
                          </View>
                        ) : null}
                      </View>
                    )}
                    supportingText={testnet}
                  />
                  <AppIcon name="chevronRight" size={17} color={styles.accountChevron.color} />
                </Pressable>
                {!backupAction ? (
                  <View style={styles.accountCopy}>
                    <CopyAddressButton
                      key={account.address}
                      address={account.address}
                      numberOfLines={fullAddress ? 0 : 1}
                      copyPublicText={copyPublicText}
                    />
                  </View>
                ) : null}
              </View>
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

      </ScrollView>
    </Screen>
  );
}
