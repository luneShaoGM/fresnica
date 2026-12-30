import { AppIcon } from '@ui/components/AppIcon';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { AccountAvatar } from './AccountAvatar';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { findContact, type Contact } from '@capabilities/contacts/contacts';
import { resolveLocalIdentityDisplay } from '@capabilities/contacts/resolveLocalIdentity';
import type { AccountRecord } from '@capabilities/account/types';
import { AccountIdentityCard, BottomSheet, bottomSheetContentScrollStyle } from '@ui/components';
import { AccountIdentity } from '@ui/components/AccountIdentityCard';
import { CopyAddressButton } from '@features/accounts/CopyAddressButton';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { ContactEditor, type ContactEditorHandle } from './ContactEditor';
import { contactError, contactShareUri, type ContactBook, type ContactScanner, type Recipient } from './contactBook';
import { createStyles } from './styles';
import { useContactList } from './useContactList';

type Props = Recipient &
  Readonly<{
    book: ContactBook;
    label: string;
    accounts?: readonly AccountRecord[];
    scanner?: ContactScanner;
    active?: boolean;
    editable?: boolean;
    compact?: boolean;
    inline?: boolean;
    externalLabel?: boolean;
    detailPlacement?: 'primary' | 'field';
    forceFullAddress?: boolean;
    details?: 'review' | 'result';
    displayMemo?: Recipient['memo'];
  }>;
export function ParticipantCard({ book, label, address, memo, displayMemo, accounts = [], scanner, active = true, editable = true, compact = false, inline = false, externalLabel, detailPlacement, forceFullAddress, details }: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const { contacts, failed } = useContactList(book);
  // Saving/editing stays exact; the display may fall back to a plain-address
  // contact without ever borrowing that contact's stored memo.
  const contact = findContact(contacts, address, memo);
  const identity = resolveLocalIdentityDisplay({
    address,
    memo: displayMemo ?? memo,
    contacts,
    accounts,
    networkId: book.network.id,
  });
  const displayName = identity.source === 'address' ? '' : identity.name;
  const sourceLabel =
    identity.source === 'contact'
      ? t(identity.match === 'address-only' ? 'contacts.source.addressOnly' : 'contacts.source.contact')
      : identity.source === 'account'
        ? t('contacts.source.account')
        : undefined;
  const addressOnlyHint = inline && identity.source === 'contact' && identity.match === 'address-only'
    ? sourceLabel
    : undefined;
  const accessibleIdentity = compact && displayName ? `${displayName}, ${address}` : displayName || address;
  const ownAddress = accounts.some(account => account.networkId === book.network.id && account.address === address);
  // Send review may add an unknown counterparty, but never edits an existing contact.
  const detailContactAction = Boolean(details) && editable && !ownAddress && identity.match !== 'ambiguous' &&
    book.isClassicAccountAddress(address) && (!contact || details === 'result');
  const [sheet, setSheet] = useState<'menu' | 'editor'>();
  const [error, setError] = useState<string>();
  const current = useRef<typeof sheet>(undefined);
  const editorContact = useRef<Contact | undefined>(undefined);
  const editorShareRef = useRef<ContactEditorHandle>(null);
  const generation = useRef(0);
  const capturedGeneration = generation.current;
  const live = useRef(true);
  const activeRef = useRef(active);
  activeRef.current = active;
  const close = () => {
    generation.current += 1;
    current.current = undefined;
    editorContact.current = undefined;
    setSheet(undefined);
    setError(undefined);
  };
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      generation.current += 1;
      current.current = undefined;
    };
  }, []);
  useEffect(() => {
    if (!active) close();
  }, [active]);
  const available = () => live.current && activeRef.current && capturedGeneration === generation.current;
  const openEditor = () => {
    if (!available() || current.current !== 'menu' || !editable || failed || (details && !detailContactAction)) return;
    // Pin add vs edit while the editor is open; a contact-store refresh must not retarget a draft.
    editorContact.current = contact;
    current.current = 'editor';
    setSheet('editor');
  };
  const backFromEditor = () => {
    if (!available() || current.current !== 'editor') return;
    generation.current += 1;
    editorContact.current = undefined;
    current.current = 'menu';
    setSheet('menu');
    setError(undefined);
  };
  const action = async (kind: 'copy' | 'share') => {
    if (!available() || current.current !== 'menu') return;
    setError(undefined);
    try {
      if (kind === 'copy') await book.copyPublicText(address);
      else await book.output.shareRequestUri(contactShareUri(book, { address, memo }));
    } catch (caught) {
      if (available() && current.current === 'menu') setError(contactError(caught, t));
    }
  };
  const copyDetailAddress = async (value: string) => {
    if (!available() || current.current !== 'menu') throw new Error('participant-sheet-closed');
    await book.copyPublicText(value);
  };
  const memoDetail = memo ? (
    <View style={styles.reviewMemo}>
      <Text style={styles.hint}>{`${t('contacts.memo')} · ${t(`send.memo.type.${memo.type}`)}`}</Text>
      <Text selectable style={styles.reviewFieldValue}>{memo.value}</Text>
    </View>
  ) : null;
  const resultAddress = (
    <CopyAddressButton
      address={address}
      addressStyle={styles.resultAddress}
      appearance="interface-flow"
      numberOfLines={1}
      expandableAddress
      compactInline
      copyPublicText={copyDetailAddress}
    />
  );
  return (
    <View style={inline ? undefined : styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={t('contacts.actionsHint')}
        accessibilityLabel={[`${label}: ${accessibleIdentity}`, addressOnlyHint].filter(Boolean).join(', ')}
        onPress={() => {
          if (available() && !current.current) {
            current.current = 'menu';
            setSheet('menu');
          }
        }}
      >
        {inline && detailPlacement ? (
          <AccountIdentityCard externalLabel={externalLabel} presentation={detailPlacement === 'field' ? 'detail-field' : 'compact-card'} embedded={detailPlacement !== 'primary'} fullAddress={forceFullAddress}
            avatar={<AccountAvatar address={address} active={active} size={detailPlacement === 'field' ? 28 : 32} />}
            address={address} name={displayName} label={label}
            trailing={<AppIcon name="chevronRight" size={16} color={styles.partyLabel.color} />} />
        ) : inline ? (
          <View style={styles.partyRow}>
            <Text style={styles.partyLabel}>{label}</Text>
            <Text style={styles.partyAddress}>{formatPublicAddress(address)}</Text>
            <AppIcon name="chevronRight" size={16} color={styles.partyLabel.color} />
          </View>
        ) : <AccountIdentityCard
          presentation={compact ? 'compact-card' : 'card'}
          avatar={<AccountAvatar address={address} active={active} />}
          address={address}
          name={displayName}
          label={label}
          secondary={sourceLabel}
          trailing={
            <Text
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.moreActions}
            >
              ⋯
            </Text>
          }
        />}
      </Pressable>
      {active && sheet ? (
        <BottomSheet
          visible
          title={sheet === 'editor' ? t(editorContact.current ? 'contacts.edit' : 'contacts.add') : details ? label : displayName || label}
          onClose={close}
          variant="content"
          avoidAndroidKeyboard
          keyboardBackFirst={sheet === 'editor'}
          closeLabel={t('common.close')}
          backAction={sheet === 'editor' ? { label: t('common.back'), onPress: backFromEditor } : undefined}
          headerActions={sheet === 'editor' && editorContact.current ? [{
            icon: 'share',
            label: t('contacts.share'),
            onPress: () => {
              if (available() && current.current === 'editor') void editorShareRef.current?.share();
            },
          }] : details && sheet === 'menu' ? [
            ...(details === 'result' ? [{ icon: 'share' as const, label: t('contacts.share'), onPress: () => void action('share') }] : []),
            ...(detailContactAction ? [{
              icon: contact ? 'pencil' as const : 'plus' as const,
              label: t(contact ? 'contacts.edit' : 'contacts.add'), onPress: openEditor, disabled: failed,
            }] : []),
          ] : undefined}
        >
          <ScrollView style={bottomSheetContentScrollStyle}
            contentContainerStyle={sheet === 'editor' ? undefined : styles.content}
            keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={sheet === 'editor'}>
            {sheet === 'editor' ? (
              <ContactEditor
                book={book}
                hideTitle
                usesSheetHeader
                shareRef={editorShareRef}
                scanner={scanner}
                initial={editorContact.current ?? { name: '', address, memo }}
                id={editorContact.current?.id}
                onClose={close}
                isCurrent={() => available() && current.current === 'editor'}
              />
            ) : details ? (
              <>
                {details === 'result' ? (
                  <View>
                    <View style={styles.resultIdentity}>
                      {displayName ? (
                        <AccountIdentity
                          address={address}
                          name={displayName}
                          avatar={<AccountAvatar address={address} active={false} size={36} />}
                          nameAccessory={sourceLabel ? (
                            <View style={styles.sourceBadge}>
                              <Text style={styles.sourceBadgeText}>{sourceLabel}</Text>
                            </View>
                          ) : undefined}
                          addressContent={() => resultAddress}
                        />
                      ) : (
                        <>
                          <AccountAvatar address={address} active={false} size={36} />
                          <View style={styles.resultAddressOnly}>{resultAddress}</View>
                        </>
                      )}
                    </View>
                    {memoDetail}
                  </View>
                ) : (
                  <>
                    {displayName ? (
                      <AccountIdentity
                        address={address}
                        name={displayName}
                        avatar={<AccountAvatar address={address} active={false} size={36} />}
                        supportingText={sourceLabel}
                        showAddress={false}
                      />
                    ) : null}
                    <View>
                      <View style={styles.reviewAddressCard}>
                        <CopyAddressButton
                          address={address}
                          addressStyle={styles.reviewAddress}
                          appearance="interface-flow"
                          numberOfLines={0}
                          copyPublicText={copyDetailAddress}
                        />
                      </View>
                      {memoDetail}
                    </View>
                  </>
                )}
                {details === 'review' ? (
                  <NativeButton appearance="interface-flow" label={t('contacts.share')} variant="secondary" onPress={() => void action('share')} />
                ) : null}
                {failed || error ? <Text accessibilityRole="alert" style={styles.error}>{error ?? t('contacts.error.storage')}</Text> : null}
              </>
            ) : (
              <>
                {addressOnlyHint ? <Text style={styles.hint}>{addressOnlyHint}</Text> : null}
                <Text selectable style={styles.address}>
                  {address}
                </Text>
                {memo ? (
                  <Text selectable style={styles.address}>{`${t(`send.memo.type.${memo.type}`)}: ${memo.value}`}</Text>
                ) : null}
                <Text style={styles.hint}>{t('contacts.local')}</Text>
                <NativeButton label={t('contacts.copy')} variant="quiet" onPress={() => void action('copy')} />
                <NativeButton label={t('contacts.share')} variant="quiet" onPress={() => void action('share')} />
                {editable ? (
                  <NativeButton
                    label={t(contact ? 'contacts.edit' : 'contacts.add')}
                    variant="primary"
                    disabled={failed}
                    onPress={openEditor}
                  />
                ) : null}
                {failed || error ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {error ?? t('contacts.error.storage')}
                  </Text>
                ) : null}
              </>
            )}
          </ScrollView>
        </BottomSheet>
      ) : null}
    </View>
  );
}
