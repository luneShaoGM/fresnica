import React, { useEffect, useRef } from 'react';
import { NativeModules, Platform, requireNativeComponent, StyleSheet, type NativeSyntheticEvent, type ViewProps } from 'react-native';
import type { PublicQrGalleryResult, PublicQrGalleryViewProps, RecoveryQrGalleryViewProps } from '@capabilities/request/RequestScannerViewPort';

type NativeProps = ViewProps & Readonly<{
  active: boolean;
  onGalleryResult: (event: NativeSyntheticEvent<PublicQrGalleryResult>) => void;
}>;

function embeddedGalleryAvailable(key: 'embeddedPublicQrGallery' | 'embeddedRecoveryQrGalleryV1'): boolean {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 36) return false;
  const module = NativeModules.RequestPhotoQr;
  try {
    // Built-in compatibility layers can expose native constants as either a
    // method or own properties. Never assume the native picker is present.
    return (module?.getConstants?.()?.[key] ?? module?.[key]) === true;
  } catch {
    return false;
  }
}

const NativeGallery = embeddedGalleryAvailable('embeddedPublicQrGallery')
  ? requireNativeComponent<NativeProps>('FresnicaEmbeddedPublicQrGallery')
  : undefined;

export const EmbeddedPublicQrGalleryView: React.ComponentType<PublicQrGalleryViewProps> | undefined = NativeGallery
  ? function EmbeddedPublicQrGallery({ active, onResult }) {
      return <NativeGallery active={active} onGalleryResult={event => onResult(event.nativeEvent)} style={styles.surface} />;
    }
  : undefined;

const styles = StyleSheet.create({ surface: { flex: 1 } });

// Separate, immutable native view identities: a public picker can never emit
// a recovery result. Old binaries cannot enable this path through Metro alone.
type RecoveryEvent = Readonly<{ status: 'ready' | 'cancelled' | 'error' | 'empty' | 'invalid'; ticket?: string }>;
type RecoveryNativeProps = ViewProps & Readonly<{
  active: boolean; onGalleryResult(event: NativeSyntheticEvent<RecoveryEvent>): void;
}>;
const recoveryViews = embeddedGalleryAvailable('embeddedRecoveryQrGalleryV1') ? {
  mnemonic: requireNativeComponent<RecoveryNativeProps>('FresnicaEmbeddedMnemonicQrGallery'),
  secret: requireNativeComponent<RecoveryNativeProps>('FresnicaEmbeddedSecretQrGallery'),
} : undefined;
export const EmbeddedRecoveryQrGalleryView: React.ComponentType<RecoveryQrGalleryViewProps> | undefined = recoveryViews
  ? function EmbeddedRecoveryQrGallery({ active, kind, isCurrent, onResult }) {
      const live = useRef(true);
      useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
      const Gallery = recoveryViews[kind];
      return <Gallery active={active} style={styles.surface} onGalleryResult={async event => {
        if (!live.current || !isCurrent()) return;
        const { status, ticket } = event.nativeEvent;
        if (status !== 'ready') { onResult({ status }); return; }
        try {
          const value: unknown = typeof ticket === 'string'
            ? await NativeModules.RequestPhotoQr.takeRecoveryQr(ticket, kind) : undefined;
          if (live.current && isCurrent()) onResult(typeof value === 'string' && value.length <= 1024
            ? { status: 'recovery', value } : { status: 'invalid' });
        } catch {
          if (live.current && isCurrent()) onResult({ status: 'error' });
        }
      }} />;
    } : undefined;
