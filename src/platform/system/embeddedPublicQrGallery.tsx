import React from 'react';
import { NativeModules, Platform, requireNativeComponent, StyleSheet, type NativeSyntheticEvent, type ViewProps } from 'react-native';
import type { PublicQrGalleryResult, PublicQrGalleryViewProps } from '@capabilities/request/RequestScannerViewPort';

type NativeProps = ViewProps & Readonly<{
  active: boolean;
  onGalleryResult: (event: NativeSyntheticEvent<PublicQrGalleryResult>) => void;
}>;

function embeddedGalleryAvailable(): boolean {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 36) return false;
  const module = NativeModules.RequestPhotoQr;
  try {
    // Built-in compatibility layers can expose native constants as either a
    // method or own properties. Never assume the native picker is present.
    return (module?.getConstants?.()?.embeddedPublicQrGallery ?? module?.embeddedPublicQrGallery) === true;
  } catch {
    return false;
  }
}

const NativeGallery = embeddedGalleryAvailable()
  ? requireNativeComponent<NativeProps>('FresnicaEmbeddedPublicQrGallery')
  : undefined;

export const EmbeddedPublicQrGalleryView: React.ComponentType<PublicQrGalleryViewProps> | undefined = NativeGallery
  ? function EmbeddedPublicQrGallery({ active, onResult }) {
      return <NativeGallery active={active} onGalleryResult={event => onResult(event.nativeEvent)} style={styles.surface} />;
    }
  : undefined;

const styles = StyleSheet.create({ surface: { flex: 1 } });
