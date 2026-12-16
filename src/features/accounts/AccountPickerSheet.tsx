import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, Text, View } from 'react-native';

import { orderAccounts } from '@capabilities/account/accountOrder';
import { isAccountReadOnly } from '@capabilities/account/isAccountReadOnly';
import type { AccountRecord } from '@capabilities/account/types';
import { useLocalization } from '../../locale';
import { AppIcon } from '@ui/components/AppIcon';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { BottomSheet } from '@ui/components/BottomSheet';
import { findReviewValueCollisions } from '@ui/components/ReviewDetails/ReviewDetails';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { useThemedStyles } from '@ui/theme';

import { AccountAvatar } from '../contacts/AccountAvatar';
import { ACCOUNT_PICKER_AVATAR_SIZE, createStyles } from './AccountPickerSheet.styles';
import { discreetAccountLabel } from './discreetAccountLabel';
import { PendingBackupBadge } from './PendingBackupBadge';

type Props = Readonly<{
  accounts: readonly AccountRecord[];
  pendingBackupAccount?: AccountRecord;
  deferredBackupAccountIds?: readonly string[];
  selectedAccountId: string;
  visible: boolean;
  active?: boolean;
  hideAddresses?: boolean;
  onToggleAddresses?: () => void;
  isWatchOnlyAccount: (accountId: string) => boolean;
  onAddAccount?: () => void;
  onRequestClose: () => void;
  onSelectAccount: (accountId: string) => void | Promise<void>;
}>;

export function AccountPickerSheet({
  accounts,
  pendingBackupAccount,
  deferredBackupAccountIds,
  selectedAccountId,
  visible,
  active = true,
  hideAddresses = false,
  onToggleAddresses,
  isWatchOnlyAccount,
  onAddAccount,
  onRequestClose,
  onSelectAccount,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [status, setStatus] = useState<'idle' | 'selecting' | 'error'>('idle');
  const closingOrSelecting = useRef(false);
  const selecting = status === 'selecting';
  const presentation = useRef({ visible, active, epoch: 0 });
  if (presentation.current.visible !== visible || presentation.current.active !== active) {
    presentation.current = { visible, active, epoch: presentation.current.epoch + 1 };
  }
  const presentedEpoch = presentation.current.epoch;

  useEffect(() => {
    if (!visible) {
      closingOrSelecting.current = false;
      setStatus('idle');
    }
  }, [visible]);

  const close = () => {
    if (!visible || closingOrSelecting.current) return false;
    closingOrSelecting.current = true;
    onRequestClose();
    return true;
  };

  const select = async (accountId: string) => {
    if (!visible || !active || closingOrSelecting.current) return;

    closingOrSelecting.current = true;
    setStatus('selecting');
    try {
      await onSelectAccount(accountId);
      onRequestClose();
    } catch {
      closingOrSelecting.current = false;
      setStatus('error');
      AccessibilityInfo.announceForAccessibility(t('accounts.select.error'));
    }
  };

  // Saved test-build accounts retain their backup badge until verified.
  const displayedAccounts = pendingBackupAccount && !pendingBackupAccount.hidden &&
    !accounts.some(account => account.id === pendingBackupAccount.id)
    ? orderAccounts([...accounts, pendingBackupAccount])
    : accounts;
  const collisions = visible && !hideAddresses
    ? findReviewValueCollisions(displayedAccounts.map(account => account.address))
    : undefined;
  const headerActions: NonNullable<React.ComponentProps<typeof BottomSheet>['headerActions']>[number][] = [];
  if (onToggleAddresses) {
    headerActions.push({
      id: 'account-address-privacy',
      icon: hideAddresses ? 'eyeOff' : 'eye',
      label: t(hideAddresses ? 'accounts.select.showAddresses' : 'settings.privacy.discreetHome'),
      disabled: !visible || !active || selecting,
      selected: hideAddresses,
      onPress: () => {
        const current = presentation.current;
        if (current.visible && current.active && current.epoch === presentedEpoch && !closingOrSelecting.current) {
          onToggleAddresses();
        }
      },
    });
  }
  if (onAddAccount) {
    headerActions.push({
      icon: 'plus',
      label: t('accounts.add.title'),
      disabled: selecting,
      onPress: () => { if (close()) onAddAccount(); },
    });
  }
  return (
    <BottomSheet animateUserClose variant="content" title={t('accounts.select.title')} closeDisabled={selecting}
      closeLabel={t('common.close')} onClose={close} visible={visible}
      headerActions={headerActions.length ? headerActions : undefined}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View>
          {visible
            ? displayedAccounts.map((account, index) => {
                const pending = pendingBackupAccount?.id === account.id;
                const backupUnverified = pending || deferredBackupAccountIds?.includes(account.id);
                const selected = !pending && account.id === selectedAccountId;
                const disabled = !active || selecting;
                const label = hideAddresses
                  ? discreetAccountLabel(account) ?? t('home.privacy.numberedAccount', { index: index + 1 })
                  : account.label || t('home.privacy.numberedAccount', { index: index + 1 });
                const fullAddress = collisions?.has(account.address) === true;
                const readOnlyLabel = !pending && isAccountReadOnly(account.identityKind, !isWatchOnlyAccount(account.id))
                  ? t('accounts.access.readOnly')
                  : undefined;
                const kind = !pending && account.identityKind === 'contract' ? t('accounts.select.kind.contract') : undefined;
                return (
                  <Pressable
                    accessibilityLabel={[
                      label, kind, readOnlyLabel, backupUnverified ? t('accounts.backup.unverified') : undefined,
                      !hideAddresses && label !== account.address && account.address,
                    ].filter(Boolean).join(', ')}
                    accessibilityRole="radio"
                    accessibilityState={{ disabled, selected }}
                    disabled={disabled}
                    key={account.id}
                    onPress={() => select(account.id)}
                    style={({ pressed }) => [
                      styles.row,
                      selecting ? styles.rowDisabled : undefined,
                      pressed && !disabled ? styles.rowPressed : undefined,
                    ]}
                  >
                    {index < displayedAccounts.length - 1 ? (
                      <View accessible={false} pointerEvents="none" style={styles.divider} />
                    ) : null}
                    {pending
                      ? <AccountAvatarImage seed={account.address} size={ACCOUNT_PICKER_AVATAR_SIZE} />
                      : <AccountAvatar address={account.address} active={active && visible} size={ACCOUNT_PICKER_AVATAR_SIZE} />}
                    <View style={styles.identity}>
                      <View style={styles.nameRow}>
                        <Text numberOfLines={2} style={styles.label}>{label}</Text>
                        {kind ? <Text style={styles.kind}>{kind}</Text> : null}
                        {readOnlyLabel ? <Text style={styles.kind}>{readOnlyLabel}</Text> : null}
                        {backupUnverified ? <PendingBackupBadge /> : null}
                      </View>
                      {hideAddresses ? null : (
                        <Text numberOfLines={fullAddress ? undefined : 1} style={styles.address}>
                          {fullAddress ? account.address : formatPublicAddress(account.address)}
                        </Text>
                      )}
                    </View>
                    <View style={styles.checkSlot}>
                      {selected ? <AppIcon name="check" size={20} /> : null}
                    </View>
                  </Pressable>
                );
              })
            : null}
        </View>
        {status === 'error' ? <Text style={styles.error}>{t('accounts.select.error')}</Text> : null}
      </ScrollView>
    </BottomSheet>
  );
}
