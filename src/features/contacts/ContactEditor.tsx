import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { SelectField } from '@ui/components/SelectField';
import { Text, TextInput, View } from 'react-native';
import { saveContact, type ContactDraft } from '@capabilities/contacts/contacts';
import type { StellarPaymentMemo } from '@capabilities/stellar/types';
import { Field } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import {
  contactError,
  contactShareUri,
  scannedContactRecipient,
  type ContactBook,
  type ContactScanner,
} from './contactBook';
import { LocalQrScanSheet } from './LocalQrScanSheet';
import { createStyles } from './styles';
import { AccountAvatar } from './AccountAvatar';

export type ContactEditorHandle = Readonly<{ share: () => Promise<void> }>;

type Props = Readonly<{
  book: ContactBook;
  initial?: ContactDraft;
  id?: string;
  onClose(): void;
  isCurrent?: () => boolean;
  scanner?: ContactScanner;
  hideTitle?: boolean;
  usesSheetHeader?: boolean;
  presentation?: 'settings-page';
  shareRef?: React.Ref<ContactEditorHandle>;
}>;
export function ContactEditor({
  book, initial, id, onClose, isCurrent = () => true, scanner, hideTitle = false, usesSheetHeader = false, presentation, shareRef,
}: Props) {
  const { t } = useLocalization();
  const settingsPage = presentation === 'settings-page';
  const styles = useThemedStyles(createStyles);
  const [name, setName] = useState(initial?.name ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [memoType, setMemoType] = useState<'none' | StellarPaymentMemo['type']>(initial?.memo?.type ?? 'none');
  const [memoValue, setMemoValue] = useState(initial?.memo?.value ?? '');
  const [error, setError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [addressFocused, setAddressFocused] = useState(false);
  const scanSession = useRef(0);
  const scanning = useRef(false);
  const returningFromGrant = useRef(false);
  const live = useRef(true);
  const deleting = useRef(false);
  const generation = useRef(0);
  const capturedGeneration = generation.current;
  useEffect(() => {
    const mountedScanSession = scanSession.current;
    live.current = true;
    return () => {
      live.current = false;
      // StrictMode effect replay before the first scan must not retire editor actions.
      if (scanSession.current !== mountedScanSession) scanSession.current += 1;
    };
  }, []);
  const available = () => live.current && isCurrent() && capturedGeneration === generation.current;
  const closeScanner = () => {
    scanSession.current += 1;
    scanning.current = false;
    setScanOpen(false);
  };
  const close = () => {
    if (!available()) return;
    closeScanner();
    generation.current += 1;
    live.current = false;
    onClose();
  };
  const scanGeneration = scanSession.current;
  const scanIsCurrent = () => available() && scanning.current && scanGeneration === scanSession.current;
  const editorActionAvailable = () => available() && !scanning.current && scanGeneration === scanSession.current;
  const beginScan = (fromGrant = false) => {
    if (!scanner || !editorActionAvailable() || deleting.current) return;
    returningFromGrant.current = fromGrant;
    scanSession.current += 1;
    scanning.current = true;
    setScanOpen(true);
  };
  useEffect(() => {
    if (settingsPage && !id && !initial && editorActionAvailable() && scanner?.ingress.claimGrantedScan?.()) {
      beginScan(true);
    }
  });
  const save = () => {
    if (!editorActionAvailable() || deleting.current) return;
    try {
      if (id && !book.store.list(book.network.id).some(row => row.id === id)) throw new Error('contact-not-found');
      saveContact(
        book,
        book.network.id,
        { name, address, ...(memoType === 'none' ? {} : { memo: { type: memoType, value: memoValue } }) },
        id,
      );
      close();
    } catch (caught) {
      setError(contactError(caught, t));
    }
  };
  const share = async () => {
    if (!id || !editorActionAvailable()) return;
    try {
      const contact = book.store.list(book.network.id).find(row => row.id === id);
      if (!contact) throw new Error('contact-not-found');
      await book.output.shareRequestUri(contactShareUri(book, contact));
    } catch (caught) {
      if (editorActionAvailable()) setError(contactError(caught, t));
    }
  };
  useImperativeHandle(shareRef, () => ({ share }));

  return (
    <View style={settingsPage ? styles.pageEditor : styles.content}>
      {!hideTitle && !settingsPage ? (
        <Text accessibilityRole="header" style={styles.title}>{t(id ? 'contacts.edit' : 'contacts.add')}</Text>
      ) : null}
      {!settingsPage ? <Text style={styles.hint}>{t('contacts.local')}</Text> : null}
      {settingsPage && id && initial?.address ? (
        <View style={styles.pageAvatar}>
          <AccountAvatar address={initial.address} active={false} size={58} />
        </View>
      ) : null}
      <Field
        label={t('contacts.name')}
        accessibilityLabel={t('contacts.name')}
        maxLength={30}
        value={name}
        onChangeText={setName}
      />
      {settingsPage ? (
        <View style={styles.pageAddressField}>
          <Text style={styles.pageFieldLabel}>{t('contacts.address')}</Text>
          <View style={[styles.pageAddressEntry, addressFocused && styles.pageAddressFocused]}>
            <TextInput
              accessibilityLabel={t('contacts.address')}
              autoCapitalize="characters"
              autoCorrect={false}
              multiline
              numberOfLines={2}
              onFocus={() => setAddressFocused(true)}
              onBlur={() => setAddressFocused(false)}
              value={address}
              onChangeText={setAddress}
              style={styles.pageAddressInput}
            />
            {scanner ? (
              <NativeIconButton
                label={t('contacts.scan.open')}
                icon={<AppIcon name="scan" size={22} />}
                onPress={() => beginScan()}
              />
            ) : null}
          </View>
          <Text style={styles.hint}>{t('contacts.classicOnly')}</Text>
        </View>
      ) : (
        <>
          <Field
            label={t('contacts.address')}
            accessibilityLabel={t('contacts.address')}
            autoCapitalize="characters"
            autoCorrect={false}
            value={address}
            onChangeText={setAddress}
          />
          {scanner ? (
            <NativeButton label={t('contacts.scan.open')} icon={<AppIcon name="scan" size={18} />} variant="quiet" onPress={() => beginScan()} />
          ) : null}
          <Text style={styles.hint}>{t('contacts.classicOnly')}</Text>
        </>
      )}
      <SelectField
        label={t('contacts.memo')}
        value={memoType}
        options={(['none', 'text', 'id', 'hash', 'return'] as const).map(type => ({
          value: type,
          label: t(`send.memo.type.${type}`),
        }))}
        disabled={!editorActionAvailable() || deleting.current}
        onValueChange={type => {
          if (!editorActionAvailable() || deleting.current || type === memoType) return;
          setMemoType(type);
          setMemoValue('');
          setError(undefined);
        }}
      />
      {memoType !== 'none' ? (
        <Field
          label={t(`send.memo.input.${memoType}`)}
          accessibilityLabel={t(`send.memo.input.${memoType}`)}
          hint={t(`send.memo.hint.${memoType}`)}
          placeholder={settingsPage ? t(`send.memo.placeholder.${memoType}`) : undefined}
          autoCapitalize={memoType === 'hash' || memoType === 'return' ? 'characters' : 'none'}
          autoCorrect={false}
          keyboardType={memoType === 'id' ? 'number-pad' : 'default'}
          value={memoValue}
          onChangeText={setMemoValue}
        />
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <View style={settingsPage ? styles.pageActions : styles.actions}>
        <NativeButton label={t('contacts.save')} onPress={save} appearance="interface-flow" variant="primary" />
        {!settingsPage && !usesSheetHeader ? (
          <NativeButton label={t('common.cancel')} onPress={close} appearance="interface-flow" variant="secondary" />
        ) : null}
        {id && !settingsPage && !usesSheetHeader ? (
          <NativeButton label={t('contacts.share')} variant="quiet" onPress={share} />
        ) : null}
        {id && !confirmDelete ? (
          <NativeButton
            label={t('contacts.delete')}
            onPress={() => {
              if (editorActionAvailable() && !deleting.current) {
                generation.current += 1;
                deleting.current = true;
                setConfirmDelete(true);
              }
            }}
            variant="danger-outline"
          />
        ) : null}
      </View>
      {scanner && scanOpen ? (
        <LocalQrScanSheet
          key={scanGeneration}
          scanner={returningFromGrant.current ? { ...scanner, recheckPermissionOnly: true } : scanner}
          active={scanIsCurrent()}
          allowPublicGallery={settingsPage}
          isCurrent={scanIsCurrent}
          title={t('contacts.scan.title')}
          purpose={t('contacts.scan.purpose')}
          invalidMessage={t('contacts.scan.invalid')}
          onClose={() => {
            if (scanGeneration === scanSession.current) closeScanner();
          }}
          onAccept={value => {
            if (!scanIsCurrent()) return false;
            const recipient = scannedContactRecipient(book, value);
            setAddress(recipient.address);
            setMemoType(recipient.memo?.type ?? 'none');
            setMemoValue(recipient.memo?.value ?? '');
            setError(undefined);
            closeScanner();
            return true;
          }}
        />
      ) : null}
      {confirmDelete ? (
        <View style={styles.confirmation} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>
            {t('contacts.deleteConfirm')}
          </Text>
          <Text style={styles.hint}>{t('contacts.deleteDetail')}</Text>
          <NativeButton
            label={t('contacts.keep')}
            variant="quiet"
            onPress={() => {
              if (!available() || !deleting.current) return;
              generation.current += 1;
              deleting.current = false;
              setConfirmDelete(false);
            }}
          />
          <NativeButton
            label={t('contacts.delete')}
            variant="danger"
            onPress={() => {
              if (!available() || !deleting.current || !id) return;
              try {
                book.store.remove(book.network.id, id);
                close();
              } catch (caught) {
                setError(contactError(caught, t));
              }
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
