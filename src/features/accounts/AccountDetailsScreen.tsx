import type { WatchOnlyConversion } from '@capabilities/account/watchOnlyConversion';
import { WatchOnlyConversionAction } from './WatchOnlyConversionAction';
import { AccountAvatar } from '../contacts/AccountAvatar';
import React, {useEffect, useRef, useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';

import { BottomSheet } from '@ui/components/BottomSheet';
import {Button, Field, ListRow, Screen} from '@ui/components';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import type {AccountRecord} from '../../capabilities/account/types';
import {useLocalization} from '../../locale';
import { CopyAddressButton } from './CopyAddressButton';
import {useThemedStyles, type AppTheme} from '@ui/theme';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { AppIcon } from '@ui/components/AppIcon';
import { AccountAvatarImage } from '@ui/components/AccountAvatarImage';
import { discreetAccountLabel } from './discreetAccountLabel';

type Props = Readonly<{
  account: AccountRecord;
  canHide: boolean;
  protectsLegacyBackup?: boolean;
  active?: boolean;
  onRename: (label: string) => void | Promise<void>;
  onToggleHidden: () => void | Promise<void>;
  onDelete: () => void | Promise<void>;
  copyPublicText: (text: string) => Promise<void>;
  onOpenRecovery?: () => void;
  onUpgradeWatchOnly?: () => void;
  readOnly?: boolean;
  prepareWatchOnlyConversion?: () => WatchOnlyConversion;
  onConverted?: () => void;
  onCompleteBackup?: () => void;
  onBack: () => void;
}>;

type DeleteError = 'pending' | 'visible-required' | 'pending-backup' | 'generic';

export function AccountDetailsScreen({
  account,
  canHide,
  protectsLegacyBackup = false,
  active = true,
  onRename,
  onToggleHidden,
  onDelete,
  onBack,
  copyPublicText,
  onOpenRecovery,
  onUpgradeWatchOnly,
  readOnly,
  prepareWatchOnlyConversion,
  onConverted,
  onCompleteBackup,
}: Props) {
  const {t, displayPreferences} = useLocalization();
  const hideAddress = displayPreferences?.discreetHome === true;
  const editableLabel = hideAddress ? discreetAccountLabel(account) ?? '' : account.label;
  const name = editableLabel || t('accounts.defaultLabel');
  const network = account.networkId === 'stellar-mainnet' || account.networkId === 'stellar-testnet'
    ? t(`networkManage.name.${account.networkId}`) : account.networkId;
  const recoveryAction = onCompleteBackup
    ? {title: t('accounts.backup.complete'), onPress: onCompleteBackup}
    : onOpenRecovery
      ? {title: t('recovery.title'), onPress: onOpenRecovery}
      : onUpgradeWatchOnly
        ? {title: t('accounts.upgrade.title'), onPress: onUpgradeWatchOnly}
        : undefined;
  const styles = useThemedStyles(createStyles);
  const [renameVisible, setRenameVisible] = useState(false);
  const [draftLabel, setDraftLabel] = useState(editableLabel);
  const [renameState, setRenameState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [hideConfirmation, setHideConfirmation] = useState<string>();
  const visibilityBusy = useRef(false);
  const [visibilityState, setVisibilityState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deleteState, setDeleteState] = useState<'idle' | 'deleting'>('idle');
  const [deleteError, setDeleteError] = useState<DeleteError | undefined>();

  const openRename = () => {
    setDraftLabel(editableLabel);
    setRenameState('idle');
    setRenameVisible(true);
  };

  const closeRename = () => {
    if (renameState === 'saving') return;
    setRenameVisible(false);
    setRenameState('idle');
  };

  // An empty privacy placeholder must not overwrite the stored label.
  const renameDisabled = renameState === 'saving' || (hideAddress && !!account.label && !editableLabel && !draftLabel.trim());
  const saveRename = async () => {
    if (renameDisabled) return;
    setRenameState('saving');
    try {
      await onRename(draftLabel);
      setRenameVisible(false);
      setRenameState('idle');
    } catch {
      setRenameState('error');
    }
  };

  const canHideNow = canHide && !protectsLegacyBackup;
  const confirmVisible = active && !account.hidden && canHideNow && hideConfirmation === account.id;
  useEffect(() => {
    if (!active) setHideConfirmation(undefined);
  }, [active]);
  const closeHide = () => {
    if (visibilityBusy.current) return;
    setHideConfirmation(undefined);
    setVisibilityState('idle');
  };

  const saveVisibility = async (hide: boolean) => {
    if (!active || visibilityBusy.current || (hide ? !confirmVisible : !account.hidden)) return;
    visibilityBusy.current = true;
    setVisibilityState('saving');
    try {
      await onToggleHidden();
      setHideConfirmation(undefined);
      setVisibilityState('idle');
    } catch {
      setVisibilityState('error');
    } finally {
      visibilityBusy.current = false;
    }
  };

  const requestVisibility = () => {
    if (!active || visibilityBusy.current) return;
    if (account.hidden) void saveVisibility(false);
    else if (canHideNow) {
      setVisibilityState('idle');
      setHideConfirmation(account.id);
    }
  };

  const openDelete = () => {
    setDeleteError(undefined);
    setDeleteState('idle');
    setDeleteVisible(true);
  };

  const closeDelete = () => {
    if (deleteState === 'deleting') return;
    setDeleteVisible(false);
    setDeleteError(undefined);
  };

  const confirmDelete = async () => {
    if (deleteState === 'deleting') return;
    setDeleteState('deleting');
    setDeleteError(undefined);
    try {
      await onDelete();
    } catch (error) {
      setDeleteState('idle');
      setDeleteError(resolveDeleteError(error));
    }
  };

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader compact title={t('accounts.details.title')} backLabel={t('common.back')} onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.section}>
          <View style={styles.identityBlock}>
            <AccountIdentity
              address={hideAddress ? '' : account.address}
              avatar={hideAddress
                ? <AccountAvatarImage seed={account.address} size={38} />
                : <AccountAvatar address={account.address} active={active && !account.hidden} size={38} />}
              name={name}
              showAddress={!hideAddress}
              addressContent={() => (
                <CopyAddressButton
                  key={account.address}
                  address={account.address}
                  copyPublicText={copyPublicText}
                  addressStyle={styles.address}
                  appearance="interface-flow"
                  expandableAddress
                  compactInline
                />
              )}
            />
            <NativeIconButton
              label={t('accounts.rename.open')}
              icon={<AppIcon name="pencil" size={16} color={styles.detailValue.color} />}
              onPress={openRename}
            />
          </View>
          <View style={styles.metadata}>
            <DetailRow label={t('accounts.details.network')} value={network} styles={styles} />
            <DetailRow label={t('accounts.details.identity')} value={t(`accounts.select.kind.${account.identityKind}`)} styles={styles} />
            {readOnly ? <DetailRow label={t('accounts.convert.access')} value={t('accounts.access.readOnly')} styles={styles} /> : null}
          </View>
        </View>

        <View style={[styles.section, styles.actions]}>
          {recoveryAction ? <ListRow appearance="settings" navigation {...recoveryAction} /> : null}
          {prepareWatchOnlyConversion && onConverted ? (
            <WatchOnlyConversionAction
              key={account.id}
              active={active}
              prepare={prepareWatchOnlyConversion}
              onConverted={onConverted}
            />
          ) : null}
          <ListRow
            appearance="settings"
            disabled={visibilityState === 'saving' || (!account.hidden && !canHideNow)}
            title={
              visibilityState === 'saving'
                ? t('accounts.visibility.saving')
                : account.hidden
                  ? t('accounts.visibility.restore')
                  : t('accounts.visibility.hide')
            }
            onPress={requestVisibility}
          />
          {!account.hidden && !canHideNow ? (
            <Text style={styles.lifecycleNote}>{t(protectsLegacyBackup ? 'accounts.backup.beforeRemovingSigner' : 'accounts.visibility.lastVisible')}</Text>
          ) : null}
          {visibilityState === 'error' && !confirmVisible ? (
            <Text accessibilityLiveRegion="polite" style={[styles.lifecycleNote, styles.lifecycleError]}>
              {t('accounts.visibility.error')}
            </Text>
          ) : null}
          <ListRow
            appearance="settings"
            last
            title={t('accounts.delete.open')}
            disabled={!!onCompleteBackup || protectsLegacyBackup}
            onPress={openDelete}
            trailing={<AppIcon name="trash" size={18} color={styles.lifecycleError.color} />}
          />
          {onCompleteBackup ? <Text style={styles.lifecycleNote}>{t('accounts.backup.beforeDelete')}</Text> : null}
        </View>
      </ScrollView>

      <BottomSheet
        variant="content"
        keyboardBackFirst
        onClose={closeRename}
        closeDisabled={renameState === 'saving'}
        title={t('accounts.rename.title')}
        visible={renameVisible}
        avoidAndroidKeyboard>
        <ScrollView contentContainerStyle={styles.renameContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.sheetNote}>{t('accounts.rename.description')}</Text>
          <Field
            accessibilityLabel={t('accounts.rename.field')}
            autoCapitalize="sentences"
            label={t('accounts.rename.field')}
            onChangeText={setDraftLabel}
            placeholder={t('accounts.rename.placeholder')}
            value={draftLabel}
          />
          {renameState === 'error' ? (
            <Text accessibilityLiveRegion="polite" style={styles.renameError}>
              {t('accounts.rename.error')}
            </Text>
          ) : null}
          <View style={styles.renameActions}>
            <View style={styles.walletAction}><Button
              disabled={renameState === 'saving'}
              label={t('accounts.rename.cancel')}
              onPress={closeRename}
              variant="secondary"
            /></View>
            <View style={styles.walletAction}><Button
              disabled={renameDisabled}
              label={renameState === 'saving' ? t('accounts.rename.saving') : t('accounts.rename.save')}
              onPress={saveRename}
            /></View>
          </View>
        </ScrollView>
      </BottomSheet>

      <BottomSheet
        variant="content"
        title={t('accounts.visibility.hide')}
        visible={confirmVisible}
        closeDisabled={visibilityState === 'saving'}
        onClose={closeHide}>
        <View style={styles.renameContent}>
          <Text style={styles.sheetNote}>{t('accounts.visibility.confirmDescription')}</Text>
          {visibilityState === 'error' ? (
            <Text accessibilityLiveRegion="polite" style={styles.lifecycleError}>{t('accounts.visibility.error')}</Text>
          ) : null}
          <View style={styles.renameActions}>
            <View style={styles.walletAction}><Button
              disabled={visibilityState === 'saving'}
              label={t('common.cancel')}
              onPress={closeHide}
              variant="secondary"
            /></View>
            <View style={styles.walletAction}><Button
              disabled={visibilityState === 'saving'}
              label={t(visibilityState === 'saving' ? 'accounts.visibility.saving' : 'accounts.visibility.hide')}
              onPress={() => void saveVisibility(true)}
            /></View>
          </View>
        </View>
      </BottomSheet>

      <BottomSheet
        variant="content"
        onClose={closeDelete}
        closeDisabled={deleteState === 'deleting'}
        title={t('accounts.delete.title')}
        visible={deleteVisible}>
        <ScrollView contentContainerStyle={styles.renameContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.sheetNote}>{t('accounts.delete.description')}</Text>
          {deleteError ? (
            <Text accessibilityLiveRegion="polite" style={styles.lifecycleError}>
              {t(deleteErrorKey(deleteError))}
            </Text>
          ) : null}
          <View style={styles.renameActions}>
            <View style={styles.walletAction}><Button disabled={deleteState === 'deleting'} label={t('accounts.delete.cancel')} onPress={closeDelete} variant="secondary" /></View>
            <View style={styles.walletAction}><NativeButton
              appearance="interface-flow"
              label={t('accounts.delete.confirm')}
              loading={deleteState === 'deleting'}
              loadingLabel={t('accounts.delete.deleting')}
              onPress={confirmDelete}
              variant="danger"
            /></View>
          </View>
        </ScrollView>
      </BottomSheet>
    </Screen>
  );
}

function resolveDeleteError(error: unknown): DeleteError {
  if (error instanceof Error && error.message === 'account-delete-blocked-by-pending-submission') return 'pending';
  if (error instanceof Error && error.message === 'account-delete-requires-visible-account') return 'visible-required';
  if (error instanceof Error && error.message === 'account-removal-blocked-by-pending-backup') return 'pending-backup';
  return 'generic';
}

function deleteErrorKey(error: DeleteError): string {
  if (error === 'pending') return 'accounts.delete.pendingError';
  if (error === 'visible-required') return 'accounts.delete.visibleRequired';
  if (error === 'pending-backup') return 'accounts.backup.beforeRemovingSigner';
  return 'accounts.delete.error';
}

type Styles = ReturnType<typeof createStyles>;

function DetailRow({label, value, styles}: Readonly<{label: string; value: string; styles: Styles}>) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text numberOfLines={2} selectable style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  content: {paddingTop: 12, paddingHorizontal: 16, paddingBottom: 34},
  identityBlock: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, paddingVertical: 6},
  address: {fontSize: 11, lineHeight: 17, color: theme.colors.textPrimary, fontVariant: ['tabular-nums']},
  section: surfaceGroupChrome(theme).card,
  metadata: {paddingHorizontal: 13, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border},
  detailRow: {
    minHeight: 23,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  detailLabel: {maxWidth: '45%', flexShrink: 1, fontSize: 11, lineHeight: 16, color: theme.colors.textSecondary},
  detailValue: {flex: 1, fontSize: 11, lineHeight: 16, color: theme.colors.textPrimary, fontWeight: '600', textAlign: 'right'},
  walletAction: {flexGrow: 1, flexBasis: 125, minWidth: 0},
  actions: {marginTop: 12},
  lifecycleNote: {...theme.typography.caption, color: theme.colors.textSecondary, paddingHorizontal: 13, paddingVertical: 6},
  lifecycleError: {...theme.typography.body, color: theme.colors.negative},
  renameContent: {gap: 13, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10},
  renameActions: {flexDirection: 'row', flexWrap: 'wrap', gap: 9},
  sheetNote: {fontSize: 13, lineHeight: 20, color: theme.colors.textSecondary},
  renameError: {...theme.typography.body, color: theme.colors.negative},
  pressed: {opacity: 0.68},
  });
}
