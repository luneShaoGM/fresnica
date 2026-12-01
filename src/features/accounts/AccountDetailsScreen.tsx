import { AccountAvatar } from '../contacts/AccountAvatar';
import React, {useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';

import {AppModal, Button, Field, Screen} from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import type {AccountRecord} from '../../capabilities/account/types';
import {useLocalization} from '../../locale';
import { CopyAddressButton } from './CopyAddressButton';
import {useThemedStyles, type AppTheme} from '@ui/theme';
import { contrastText } from '@ui/theme/appearanceTheme';

type Props = Readonly<{
  account: AccountRecord;
  canHide: boolean;
  active?: boolean;
  onSend: () => void;
  onManageAssets: () => void;
  onRename: (label: string) => void | Promise<void>;
  onToggleHidden: () => void | Promise<void>;
  onDelete: () => void | Promise<void>;
  copyPublicText: (text: string) => Promise<void>;
  onOpenRecovery?: () => void;
  onBack: () => void;
}>;

type DeleteError = 'pending' | 'visible-required' | 'generic';

export function AccountDetailsScreen({
  account,
  canHide,
  active = true,
  onSend,
  onManageAssets,
  onRename,
  onToggleHidden,
  onDelete,
  onBack,
  copyPublicText,
  onOpenRecovery,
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
      <CenteredPageHeader title={t('accounts.details.title')} backLabel={t('common.back')} onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.identityBlock}>
          <AccountAvatar address={account.address} active={active} size={68} />
          <Text style={styles.accountLabel}>{account.label || t('accounts.defaultLabel')}</Text>
          <Button label={t('accounts.rename.open')} onPress={openRename} variant="ghost" />
          <CopyAddressButton key={account.address} address={account.address} copyPublicText={copyPublicText} numberOfLines={0} addressStyle={styles.address} />
        </View>

        <View style={styles.section}>
          <DetailRow label={t('accounts.details.identity')} value={t(`accounts.select.kind.${account.identityKind}`)} styles={styles} />
          <DetailRow label={t('accounts.details.network')} value={account.networkId} styles={styles} />
          <DetailRow label={t('accounts.details.visibility')} value={t(account.hidden ? 'accounts.hidden' : 'accounts.visible')} styles={styles} />
        </View>

        {!account.hidden ? (
          <>
            <Text style={styles.sectionLabel}>{t('accounts.details.walletActions')}</Text>
            <View style={styles.actionRow}>
              <Pressable accessibilityRole="button" onPress={onSend} style={({pressed}) => [styles.primaryAction, pressed ? styles.pressed : undefined]}>
                <Text style={styles.primaryActionText}>{t('nav.send')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onManageAssets} style={({pressed}) => [styles.secondaryAction, pressed ? styles.pressed : undefined]}>
                <Text style={styles.secondaryActionText}>{t('accounts.details.manageAssets')}</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {onOpenRecovery ? (
          <>
            <Text style={styles.sectionLabel}>{t('settings.security')}</Text>
            <View style={styles.actionRow}>
              <Button label={t('recovery.title')} onPress={onOpenRecovery} variant="secondary" />
            </View>
          </>
        ) : null}
        <Text style={styles.sectionLabel}>{t('accounts.localActions')}</Text>
        <View style={styles.actionRow}>
          <Button
            disabled={visibilityState === 'saving' || (!account.hidden && !canHide)}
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
          {!account.hidden && !canHide ? (
            <Text style={styles.lifecycleNote}>{t('accounts.visibility.lastVisible')}</Text>
          ) : null}
          {visibilityState === 'error' ? (
            <Text accessibilityLiveRegion="polite" style={styles.lifecycleError}>
              {t('accounts.visibility.error')}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={openDelete}
            style={({pressed}) => [styles.deleteAction, pressed ? styles.pressed : undefined]}>
            <Text style={styles.deleteActionText}>{t('accounts.delete.open')}</Text>
          </Pressable>
        </View>

      </ScrollView>

      <AppModal
        description={t('accounts.rename.description')}
        onRequestClose={closeRename}
        title={t('accounts.rename.title')}
        visible={renameVisible}
        scrollable>
        <View style={styles.renameContent}>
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
            <Button
              disabled={renameState === 'saving'}
              label={t('accounts.rename.cancel')}
              onPress={closeRename}
              variant="secondary"
            />
            <Button
              disabled={renameState === 'saving'}
              label={renameState === 'saving' ? t('accounts.rename.saving') : t('accounts.rename.save')}
              onPress={saveRename}
            />
          </View>
        </View>
      </AppModal>

      <AppModal
        description={t('accounts.delete.description')}
        onRequestClose={closeDelete}
        title={t('accounts.delete.title')}
        visible={deleteVisible}
        scrollable>
        <View style={styles.renameContent}>
          {deleteError ? (
            <Text accessibilityLiveRegion="polite" style={styles.lifecycleError}>
              {t(deleteErrorKey(deleteError))}
            </Text>
          ) : null}
          <View style={styles.renameActions}>
            <Button disabled={deleteState === 'deleting'} label={t('accounts.delete.cancel')} onPress={closeDelete} variant="secondary" />
            <Pressable
              accessibilityRole="button"
              disabled={deleteState === 'deleting'}
              onPress={confirmDelete}
              style={({pressed}) => [styles.deleteConfirm, pressed && deleteState !== 'deleting' ? styles.pressed : undefined, deleteState === 'deleting' ? styles.disabled : undefined]}>
              <Text style={styles.deleteConfirmText}>{deleteState === 'deleting' ? t('accounts.delete.deleting') : t('accounts.delete.confirm')}</Text>
            </Pressable>
          </View>
        </View>
      </AppModal>
    </Screen>
  );
}

function resolveDeleteError(error: unknown): DeleteError {
  if (error instanceof Error && error.message === 'account-delete-blocked-by-pending-submission') return 'pending';
  if (error instanceof Error && error.message === 'account-delete-requires-visible-account') return 'visible-required';
  return 'generic';
}

function deleteErrorKey(error: DeleteError): string {
  if (error === 'pending') return 'accounts.delete.pendingError';
  if (error === 'visible-required') return 'accounts.delete.visibleRequired';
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
  identityBlock: {alignItems: 'center', paddingHorizontal: 24, paddingTop: 28, paddingBottom: 24, gap: 8},
  accountLabel: {fontSize: 20, lineHeight: 25, fontWeight: '800', color: theme.colors.textPrimary},
  address: {fontSize: 10, lineHeight: 15, color: theme.colors.textSecondary, textAlign: 'center', fontVariant: ['tabular-nums']},
  section: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border},
  detailRow: {
    minHeight: 55,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
    gap: 20,
  },
  detailLabel: {maxWidth: '45%', flexShrink: 1, fontSize: 13, lineHeight: 17, color: theme.colors.textPrimary, fontWeight: '600'},
  detailValue: {flex: 1, fontSize: 12, lineHeight: 16, color: theme.colors.textSecondary, textAlign: 'right'},
  sectionLabel: {paddingHorizontal: 18, paddingTop: 24, paddingBottom: 8, fontSize: 11, color: theme.colors.textTertiary, fontWeight: '700'},
  actionRow: {paddingHorizontal: 18, gap: 10},
  primaryAction: {minHeight: 52, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.actionPrimary},
  primaryActionText: {fontSize: 15, color: theme.colors.onActionPrimary, fontWeight: '800'},
  secondaryAction: {minHeight: 52, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.surfaceMuted},
  secondaryActionText: {fontSize: 15, color: theme.colors.surfaceStrong, fontWeight: '800'},
  deleteAction: {minHeight: 52, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.colors.negative},
  deleteActionText: {fontSize: 15, color: theme.colors.negative, fontWeight: '800'},
  deleteConfirm: {minHeight: 48, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.negative},
  deleteConfirmText: {textAlign: 'center', fontSize: 15, color: contrastText(theme.colors.negative), fontWeight: '800'},
  lifecycleNote: {...theme.typography.caption, color: theme.colors.textTertiary},
  lifecycleError: {...theme.typography.body, color: theme.colors.negative},
  renameContent: {gap: theme.spacing.md},
  renameActions: {gap: theme.spacing.sm},
  renameError: {...theme.typography.body, color: theme.colors.negative},
  pressed: {opacity: 0.68},
  disabled: {opacity: 0.45},
  });
}
