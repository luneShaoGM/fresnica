import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { SelectField } from '@ui/components/SelectField';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { saveContact, type ContactDraft } from '@capabilities/contacts/contacts';
import type { StellarPaymentMemo } from '@capabilities/stellar/types';
import { BottomSheet, Field } from '@ui/components';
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
import type { RequestCameraPermissionState } from '@capabilities/request/RequestIngressPort';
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
  presentation?: 'settings-page';
  shareRef?: React.Ref<ContactEditorHandle>;
}>;
export function ContactEditor({
  book, initial, id, onClose, isCurrent = () => true, scanner, hideTitle = false, presentation, shareRef,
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
  const [scanState, setScanState] = useState<'closed' | 'checking' | 'error' | RequestCameraPermissionState>('closed');
  const [scanError, setScanError] = useState<string>();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [addressFocused, setAddressFocused] = useState(false);
  const scanSession = useRef(0);
  const scanHandled = useRef(false);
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
    setScanState('closed');
    setScanError(undefined);
    setTorchEnabled(false);
  };
  const close = () => {
    if (!available()) return;
    closeScanner();
    generation.current += 1;
    live.current = false;
    onClose();
  };
  const beginScan = async () => {
    if (
      !available() ||
      scanGeneration !== scanSession.current ||
      deleting.current ||
      !scanner ||
      scanState === 'checking' ||
      scanState === 'granted'
    )
      return;
    const session = ++scanSession.current;
    scanHandled.current = false;
    setScanState('checking');
    setScanError(undefined);
    try {
      const current = await scanner.ingress.checkCameraPermission();
      if (!available() || session !== scanSession.current) return;
      const permission = current === 'denied' ? await scanner.ingress.requestCameraPermission() : current;
      if (!available() || session !== scanSession.current) return;
      setScanState(permission);
    } catch {
      if (!available() || session !== scanSession.current) return;
      setScanState('error');
      setScanError(t('contacts.scan.cameraError'));
    }
  };
  const scanGeneration = scanSession.current;
  const scanned = (value: string) => {
    if (!available() || scanGeneration !== scanSession.current || scanState !== 'granted' || scanHandled.current)
      return;
    scanHandled.current = true;
    try {
      const recipient = scannedContactRecipient(book, value);
      setAddress(recipient.address);
      setMemoType(recipient.memo?.type ?? 'none');
      setMemoValue(recipient.memo?.value ?? '');
      setError(undefined);
      closeScanner();
    } catch {
      setScanError(t('contacts.scan.invalid'));
      setScanState('error');
    }
  };
  const scanFailure = () => {
    if (!available() || scanGeneration !== scanSession.current || scanState !== 'granted' || scanHandled.current)
      return;
    scanHandled.current = true;
    setScanError(t('contacts.scan.cameraError'));
    setScanState('error');
  };
  const editorActionAvailable = () => available() && scanState === 'closed' && scanGeneration === scanSession.current;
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
                onPress={() => { void beginScan(); }}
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
            <NativeButton label={t('contacts.scan.open')} icon={<AppIcon name="scan" size={18} />} variant="quiet" onPress={() => void beginScan()} />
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
        {!settingsPage ? (
          <NativeButton label={t('common.cancel')} onPress={close} appearance="interface-flow" variant="secondary" />
        ) : null}
        {id && !settingsPage ? (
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
      {scanner && scanState !== 'closed' ? (
        <BottomSheet
          visible
          title={t('contacts.scan.title')}
          onClose={() => {
            if (scanGeneration === scanSession.current) closeScanner();
          }}
          closeLabel={t('common.cancel')}
        >
          <ScrollView contentContainerStyle={styles.scanContent}>
            <Text style={styles.hint}>{t('contacts.scan.purpose')}</Text>
            {scanState === 'granted' ? (
              <View style={styles.scanFrame}>
                <scanner.ScannerView
                  active={available() && scanGeneration === scanSession.current}
                  torchEnabled={torchEnabled}
                  onCode={scanned}
                  onError={scanFailure}
                />
              </View>
            ) : (
              <Text accessibilityRole="alert" style={styles.hint}>
                {scanError ?? t(scanState === 'checking' ? 'contacts.scan.checking' : 'contacts.scan.permission')}
              </Text>
            )}
            {scanState === 'granted' ? (
              <NativeButton
                label={t(torchEnabled ? 'request.ingress.scan.torchOff' : 'request.ingress.scan.torchOn')}
                variant="quiet"
                onPress={() => setTorchEnabled(value => !value)}
              />
            ) : scanState === 'error' ? (
              <NativeButton label={t('activity.retry')} onPress={() => void beginScan()} variant="quiet" />
            ) : scanState !== 'checking' ? (
              <>
                <NativeButton label={t('activity.retry')} onPress={() => void beginScan()} variant="quiet" />
                {scanState === 'blocked' ? (
                  <NativeButton
                    label={t('contacts.scan.settings')}
                    variant="quiet"
                    onPress={() => {
                      const session = scanSession.current;
                      void scanner.ingress.openCameraSettings().catch(() => {
                        if (available() && session === scanSession.current)
                          setScanError(t('contacts.scan.cameraError'));
                      });
                    }}
                  />
                ) : null}
              </>
            ) : null}
            <NativeButton
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => {
                if (scanGeneration === scanSession.current) closeScanner();
              }}
            />
          </ScrollView>
        </BottomSheet>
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
