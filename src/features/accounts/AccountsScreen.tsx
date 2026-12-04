import { AccountAvatar } from '../contacts/AccountAvatar';
import React, { useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, Text, View } from 'react-native';

import { isAccountReadOnly } from '@capabilities/account/isAccountReadOnly';
import type { AccountMoveDirection } from '@capabilities/account/accountOrder';
import { Screen } from '@ui/components';
import { NativeButton } from '@ui/components/NativeButton';
import { findReviewValueCollisions } from '@ui/components/ReviewDetails/ReviewDetails';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import type { AccountRecord } from '../../capabilities/account/types';
import { useLocalization } from '../../locale';
import { createStyles } from './styles';
import { CopyAddressButton } from './CopyAddressButton';
import { useThemedStyles } from '@ui/theme';

type Props = Readonly<{
  accounts: readonly AccountRecord[];
  isWatchOnlyAccount: (accountId: string) => boolean;
  active?: boolean;
  onOpenAccount: (accountId: string) => void;
  onAddAccount: () => void;
  onMoveAccount: (accountId: string, direction: AccountMoveDirection) => void | Promise<void>;
  copyPublicText: (text: string) => Promise<void>;
  onBack: () => void;
}>;

export function AccountsScreen({
  accounts,
  isWatchOnlyAccount,
  active = true,
  onOpenAccount,
  onAddAccount,
  onMoveAccount,
  copyPublicText,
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
      <CenteredPageHeader title={t('settings.accounts')} backLabel={t('common.back')} onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {moveError ? <Text style={styles.sortError}>{t('accounts.sort.error')}</Text> : null}
        {accounts.length > 1 ? (
          <NativeButton
            label={t(sorting ? 'accounts.sort.done' : 'accounts.sort.open')}
            onPress={() => {
              setSorting(value => !value);
              setMoveError(false);
            }}
            variant="quiet"
          />
        ) : null}
        {rows.map(({ account, isReadOnly }, index) => (
          <View key={account.id} style={styles.accountGroup}>
            <View style={[styles.accountCard, account.hidden ? styles.accountCardHidden : undefined]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenAccount(account.id)}
                style={({ pressed }) => [styles.accountOpen, pressed ? styles.pressed : undefined]}
              >
                <View style={styles.accountTopRow}>
                  <AccountAvatar address={account.address} active={active} />
                  <View style={styles.accountIdentity}>
                    <Text numberOfLines={1} style={styles.accountLabel}>
                      {account.label || t('accounts.defaultLabel')}
                    </Text>
                    {isReadOnly || account.hidden ? (
                      <View style={styles.badges}>
                        {isReadOnly ? (
                          <View style={styles.accessBadge}>
                            <Text style={styles.accessBadgeText}>{t('accounts.access.readOnly')}</Text>
                          </View>
                        ) : null}
                        {account.hidden ? (
                          <View style={styles.hiddenBadge}>
                            <Text style={styles.hiddenBadgeText}>{t('accounts.hidden')}</Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </View>
                <Text style={styles.network}>{account.networkId}</Text>
              </Pressable>
              <CopyAddressButton key={account.address} address={account.address} numberOfLines={collisions.has(account.address) ? 0 : 1} copyPublicText={copyPublicText} />
            </View>
            {sorting ? (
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
        ))}

        <View style={styles.addButtonContainer}>
          <NativeButton
            icon={
              <Text allowFontScaling={false} style={styles.addIcon}>
                ＋
              </Text>
            }
            label={t('accounts.add.title')}
            onPress={onAddAccount}
            size="lg"
            variant="primary"
          />
        </View>
      </ScrollView>
    </Screen>
  );
}
