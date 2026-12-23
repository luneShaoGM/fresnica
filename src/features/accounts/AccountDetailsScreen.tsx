import type { WatchOnlyConversion } from '@capabilities/account/watchOnlyConversion';
import { WatchOnlyConversionAction } from './WatchOnlyConversionAction';
import { AccountAvatar } from '../contacts/AccountAvatar';
import React, {useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';

import { BottomSheet } from '@ui/components/BottomSheet';
import {Button, Field, Screen} from '@ui/components';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { surfaceGroupChrome } from '@ui/components/Card/surfaceGroupStyles';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import type {AccountRecord} from '../../capabilities/account/types';
import {useLocalization} from '../../locale';
import { CopyAddressButton } from './CopyAddressButton';
import {useThemedStyles, type AppTheme} from '@ui/theme';
import { NativeButton } from '@ui/components/NativeButton';

type Props = Readonly<{
  account: AccountRecord;
  canHide: boolean;
  protectsLegacyBackup?: boolean;
  active?: boolean;
  onSend?: () => void;
  onManageAssets?: () => void;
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
  onSend,
  onManageAssets,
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
  const {t} = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [renameVisible, setRenameVisible] = useState(false);
  const [draftLabel, setDraftLabel] = useState(account.label);
  const [renameState, setRenameState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [visibilityState, setVisibilityState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deleteState, setDeleteState] = useState<'idle' | 'deleting'>('idle');
  const [deleteError, setDeleteError] = useState<DeleteError | undefined>();

  const openRename = () => {
    setDraftLabel(account.label);
    setRenameState('idle');
    setRenameVisible(true);
  };

  const closeRename = () => {
    if (renameState === 'saving') return;
    setRenameVisible(false);
    setRenameState('idle');
  };

  const saveRename = async () => {
    if (renameState === 'saving') return;
    setRenameState('saving');
    try {
      await onRename(draftLabel);
      setRenameVisible(false);
      setRenameState('idle');
    } catch {
      setRenameState('error');
    }
  };

  const toggleHidden = async () => {
    if (visibilityState === 'saving') return;
    setVisibilityState('saving');
    try {
      await onToggleHidden();
      setVisibilityState('idle');
    } catch {
      setVisibilityState('error');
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
        <View style={styles.identityBlock}>
          <View style={styles.identityContent}>
            <AccountIdentity
              address={account.address}
              avatar={<AccountAvatar address={account.address} active={active && !account.hidden} size={49} />}
              name={account.label || t('accounts.defaultLabel')}
              addressContent={() => (
                <CopyAddressButton
                  key={account.address}
                  address={account.address}
                  copyPublicText={copyPublicText}
                  numberOfLines={0}
                  addressStyle={styles.address}
                  appearance="interface-flow"
                  compactInline
                />
              )}
            />
          </View>
          <Button label={t('accounts.rename.open')} onPress={openRename} variant="ghost" />
        </View>

        <View style={styles.section}>
          <DetailRow label={t('accounts.details.identity')} value={t(`accounts.select.kind.${account.identityKind}`)} styles={styles} />
          {readOnly ? <DetailRow label={t('accounts.convert.access')} value={t('accounts.access.readOnly')} styles={styles} /> : null}
          <DetailRow label={t('accounts.details.network')} value={account.networkId === 'stellar-mainnet' || account.networkId === 'stellar-testnet' ? t(`networkManage.name.${account.networkId}`) : account.networkId} styles={styles} />
          <DetailRow label={t('accounts.details.visibility')} value={t(account.hidden ? 'accounts.hidden' : 'accounts.visible')} styles={styles} />
        </View>

        {!account.hidden && (onSend || onManageAssets) ? (
          <>
            <Text style={styles.sectionLabel}>{t('accounts.details.walletActions')}</Text>
            <View style={styles.walletActions}>
              {onSend ? (
                <View style={styles.walletAction}><NativeButton appearance="interface-flow" label={t('nav.send')} variant="primary" onPress={onSend} /></View>
              ) : null}
              {onManageAssets ? (
                <View style={styles.walletAction}><NativeButton appearance="interface-flow" label={t('accounts.details.manageAssets')} variant="secondary" onPress={onManageAssets} /></View>
              ) : null}
            </View>
          </>
        ) : null}

        {onOpenRecovery || onCompleteBackup || onUpgradeWatchOnly || prepareWatchOnlyConversion ? (
          <>
            <Text style={styles.sectionLabel}>{t('settings.security')}</Text>
            <View style={styles.actionRow}>
              {onCompleteBackup ? (
                <Button label={t('accounts.backup.complete')} onPress={onCompleteBackup} variant="secondary" />
              ) : onOpenRecovery ? (
                <Button label={t('recovery.title')} onPress={onOpenRecovery} variant="secondary" />
              ) : onUpgradeWatchOnly ? (
                <Button label={t('accounts.upgrade.title')} onPress={onUpgradeWatchOnly} variant="secondary" />
              ) : null}
              {prepareWatchOnlyConversion && onConverted ? (
                <WatchOnlyConversionAction
                  key={account.id}
                  active={active}
                  prepare={prepareWatchOnlyConversion}
                  onConverted={onConverted}
                />
              ) : null}
            </View>
          </>
        ) : null}
        <Text style={styles.sectionLabel}>{t('accounts.localActions')}</Text>
        <View style={styles.actionRow}>
          <Button
            disabled={visibilityState === 'saving' || (!account.hidden && (!canHide || protectsLegacyBackup))}
            label={
              visibilityState === 'saving'
                ? t('accounts.visibility.saving')
                : account.hidden
                  ? t('accounts.visibility.restore')
                  : t('accounts.visibility.hide')
            }
            onPress={toggleHidden}
            variant="secondary"
          />
          {!account.hidden && (!canHide || protectsLegacyBackup) ? (
            <Text style={styles.lifecycleNote}>{t(protectsLegacyBackup ? 'accounts.backup.beforeRemovingSigner' : 'accounts.visibility.lastVisible')}</Text>
          ) : null}
          {visibilityState === 'error' ? (
            <Text accessibilityLiveRegion="polite" style={styles.lifecycleError}>
              {t('accounts.visibility.error')}
            </Text>
          ) : null}
          <NativeButton
            appearance="interface-flow"
            size="lg"
            label={t('accounts.delete.open')}
            disabled={!!onCompleteBackup || protectsLegacyBackup}
            onPress={openDelete}
            variant="danger-outline"
          />
          {onCompleteBackup ? <Text style={styles.lifecycleNote}>{t('accounts.backup.beforeDelete')}</Text> : null}
        </View>

      </ScrollView>

      <BottomSheet
        variant="content"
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
              disabled={renameState === 'saving'}
              label={renameState === 'saving' ? t('accounts.rename.saving') : t('accounts.rename.save')}
              onPress={saveRename}
            /></View>
          </View>
        </ScrollView>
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
  header: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  backButton: {width: 42, height: 42, alignItems: 'center', justifyContent: 'center'},
  backGlyph: {fontSize: 36, lineHeight: 38, fontWeight: '300', color: theme.colors.surfaceStrong},
  title: {flex: 1, textAlign: 'center', paddingVertical: theme.spacing.sm, fontSize: 18, lineHeight: 22, fontWeight: '800', color: theme.colors.textPrimary},
  headerSpacer: {width: 42},
  content: {paddingBottom: 34},
  identityBlock: {
    ...surfaceGroupChrome(theme).card,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    margin: 16,
    paddingHorizontal: 16,
    paddingVertical: 20,
    gap: theme.spacing.sm,
  },
  // Wrap Rename before the avatar and copy button crowd out the address.
  identityContent: {flexDirection: 'row', minWidth: 200, maxWidth: '100%', flexGrow: 1, flexShrink: 0},
  address: {fontSize: 11, lineHeight: 17, color: theme.colors.textPrimary, fontVariant: ['tabular-nums']},
  section: {...surfaceGroupChrome(theme).card, marginHorizontal: 16},
  detailRow: {
    minHeight: 47,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
    gap: 12,
  },
  detailLabel: {maxWidth: '45%', flexShrink: 1, fontSize: 11, lineHeight: 16, color: theme.colors.textSecondary},
  detailValue: {flex: 1, fontSize: 11, lineHeight: 16, color: theme.colors.textPrimary, fontWeight: '600', textAlign: 'right'},
  sectionLabel: {paddingHorizontal: 17, paddingTop: 19, paddingBottom: 9, fontSize: 12, color: theme.colors.textSecondary, fontWeight: '700'},
  actionRow: {paddingHorizontal: 16, gap: 10},
  walletActions: {paddingHorizontal: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 9},
  walletAction: {flexGrow: 1, flexBasis: 125, minWidth: 0},
  lifecycleNote: {...theme.typography.caption, color: theme.colors.textTertiary},
  lifecycleError: {...theme.typography.body, color: theme.colors.negative},
  renameContent: {gap: 13, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10},
  renameActions: {flexDirection: 'row', flexWrap: 'wrap', gap: 9},
  sheetNote: {fontSize: 13, lineHeight: 20, color: theme.colors.textSecondary},
  renameError: {...theme.typography.body, color: theme.colors.negative},
  pressed: {opacity: 0.68},
  });
}
