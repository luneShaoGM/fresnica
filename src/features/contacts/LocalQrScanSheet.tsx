import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { RequestCameraPermissionState } from '@capabilities/request/RequestIngressPort';
import { BottomSheet } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { QrCameraPanel } from '@ui/components/QrCameraPanel';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import type { PublicQrGalleryResult, RecoveryQrGalleryResult, RecoveryQrKind } from '@capabilities/request/RequestScannerViewPort';
import type { ContactScanner } from './contactBook';
import { createStyles } from './styles';
import { PublicQrGalleryContext } from './publicQrGallery';

type PermissionState = RequestCameraPermissionState | 'checking' | 'error';

type Props = Readonly<{
  scanner: ContactScanner;
  active: boolean;
  allowPublicGallery?: boolean;
  recoveryGalleryKind?: RecoveryQrKind;
  isCurrent?(): boolean;
  title: string;
  purpose: string;
  invalidMessage: string;
  onAccept(value: string): boolean;
  onClose(): void;
}>;

export function LocalQrScanSheet({
  scanner,
  active,
  allowPublicGallery = false,
  recoveryGalleryKind,
  isCurrent,
  title,
  purpose,
  invalidMessage,
  onAccept,
  onClose,
}: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [permission, setPermission] = useState<PermissionState>('checking');
  const [error, setError] = useState<string>();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const openPublicGallery = useContext(PublicQrGalleryContext);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const retireGallery = useRef<(() => void) | undefined>(undefined);
  const live = useRef(true);
  const activeRef = useRef(() => active && (isCurrent?.() ?? true));
  const attempt = useRef(0);
  const handled = useRef(false);
  const closed = useRef(false);
  activeRef.current = () => active && (isCurrent?.() ?? true);

  const begin = useCallback(async (promptIfDenied = true) => {
    if (!live.current || closed.current || !activeRef.current()) return;
    const currentAttempt = ++attempt.current;
    handled.current = false;
    setPermission('checking');
    setError(undefined);
    try {
      const current = await scanner.ingress.checkCameraPermission();
      if (!live.current || closed.current || !activeRef.current() || currentAttempt !== attempt.current) return;
      const granted = current === 'denied' && promptIfDenied ? await scanner.ingress.requestCameraPermission() : current;
      if (!live.current || closed.current || !activeRef.current() || currentAttempt !== attempt.current) return;
      setPermission(granted);
    } catch {
      if (!live.current || closed.current || !activeRef.current() || currentAttempt !== attempt.current) return;
      setPermission('error');
      setError(t('contacts.scan.cameraError'));
    }
  }, [scanner.ingress, t]);

  useEffect(() => {
    live.current = true;
    void begin(!scanner.recheckPermissionOnly);
    return () => {
      live.current = false;
      attempt.current += 1;
    };
  }, [begin, scanner.recheckPermissionOnly]);

  useEffect(
    () => () => {
      retireGallery.current?.();
      retireGallery.current = undefined;
    },
    [],
  );

  useEffect(() => {
    if (active || !retireGallery.current) return;
    retireGallery.current();
    retireGallery.current = undefined;
    setGalleryOpen(false);
  }, [active]);

  const close = () => {
    if (!live.current || closed.current) return;
    closed.current = true;
    retireGallery.current?.();
    retireGallery.current = undefined;
    attempt.current += 1;
    handled.current = true;
    onClose();
  };
  const scanAttempt = attempt.current;
  const onCode = (value: string) => {
    if (
      !live.current ||
      closed.current ||
      !activeRef.current() ||
      scanAttempt !== attempt.current ||
      permission !== 'granted' ||
      retireGallery.current ||
      handled.current
    )
      return;
    handled.current = true;
    try {
      if (onAccept(value)) {
        attempt.current += 1;
        return;
      }
    } catch {
      // Never retain or show camera payloads or parser exceptions.
    }
    if (!live.current || closed.current || !activeRef.current() || scanAttempt !== attempt.current) return;
    setError(invalidMessage);
    setPermission('error');
  };
  const onScannerError = () => {
    if (
      !live.current ||
      closed.current ||
      !activeRef.current() ||
      scanAttempt !== attempt.current ||
      permission !== 'granted' ||
      retireGallery.current ||
      handled.current
    )
      return;
    handled.current = true;
    setError(t('contacts.scan.cameraError'));
    setPermission('error');
  };

  const galleryAvailable = recoveryGalleryKind ? !!openPublicGallery?.openRecovery : allowPublicGallery && !!openPublicGallery;
  const pickPhoto = () => {
    if (
      !galleryAvailable ||
      !openPublicGallery ||
      retireGallery.current ||
      !live.current ||
      closed.current ||
      !activeRef.current() ||
      permission === 'checking'
    )
      return;
    const galleryAttempt = ++attempt.current;
    const alive = () => live.current && !closed.current && activeRef.current() && galleryAttempt === attempt.current;
    const onResult = (result: PublicQrGalleryResult | RecoveryQrGalleryResult) => {
      retireGallery.current = undefined;
      if (!alive()) return;
      setGalleryOpen(false);
      if (result.status === 'cancelled') return;
      if ((result.status === 'address' && !recoveryGalleryKind) || (result.status === 'recovery' && recoveryGalleryKind)) {
        try {
          if (onAccept(result.status === 'address' ? result.address : result.value)) {
            attempt.current += 1;
            handled.current = true;
            return;
          }
        } catch {
          // Invalid data leaves the originating form unchanged; never expose the raw result.
        }
      }
      setError(
        result.status === 'error'
          ? t('request.ingress.platformError.photo')
          : result.status === 'empty'
            ? t('request.ingress.platformError.photo-empty')
            : invalidMessage,
      );
      setPermission('error');
    };
    const owner = { isCurrent: alive, onResult };
    const retire = recoveryGalleryKind ? openPublicGallery.openRecovery?.({ ...owner, kind: recoveryGalleryKind })
      : openPublicGallery(owner);
    if (!retire) return;
    retireGallery.current = retire;
    setGalleryOpen(true);
  };

  if (galleryOpen) return null;
  const ScannerView = scanner.ScannerView;
  const albumAction = galleryAvailable && permission !== 'checking' ? (
    <NativeIconButton outlineCircle label={t('request.ingress.scan.photo')} icon={<AppIcon name="images" />} onPress={pickPhoto} />
  ) : null;
  return (
    <BottomSheet visible title={title} onClose={close} closeLabel={t('common.cancel')}>
      <ScrollView contentContainerStyle={styles.scanContent}>
        <Text style={styles.hint}>{purpose}</Text>
        {recoveryGalleryKind && galleryAvailable ? <Text style={styles.hint}>{t('accounts.add.import.photoWarning')}</Text> : null}
        {permission === 'granted' ? (
          <QrCameraPanel
            compact
            ScannerView={ScannerView}
            active={activeRef.current() && live.current && !closed.current && scanAttempt === attempt.current}
            cameraLabel={t('request.ingress.scan.camera')}
            torchLabel={t(torchEnabled ? 'request.ingress.scan.torchOff' : 'request.ingress.scan.torchOn')}
            torchEnabled={torchEnabled}
            onCode={onCode}
            onError={onScannerError}
            onToggleTorch={() => setTorchEnabled(value => !value)}
          >
            {albumAction}
          </QrCameraPanel>
        ) : (
          <Text accessibilityRole="alert" style={styles.hint}>
            {error ?? t(permission === 'checking' ? 'contacts.scan.checking' : 'contacts.scan.permission')}
          </Text>
        )}
        {permission === 'error' || permission === 'denied' || permission === 'blocked' ? (
          <NativeButton label={t('activity.retry')} variant="quiet" onPress={() => void begin()} />
        ) : null}
        {permission === 'blocked' ? (
          <NativeButton
            label={t('contacts.scan.settings')}
            variant="quiet"
            onPress={() => {
              const currentAttempt = attempt.current;
              void scanner.ingress.openCameraSettings().catch(() => {
                if (live.current && activeRef.current() && currentAttempt === attempt.current) {
                  setError(t('contacts.scan.cameraError'));
                }
              });
            }}
          />
        ) : null}
        {permission !== 'granted' && albumAction ? <View style={styles.scanIconActions}>{albumAction}</View> : null}
      </ScrollView>
    </BottomSheet>
  );
}
