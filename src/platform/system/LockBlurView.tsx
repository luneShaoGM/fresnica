import React from 'react';
import { requireNativeComponent, StyleSheet, UIManager, type ViewProps } from 'react-native';

const name = 'FresnicaLockBlur';
const NativeLockBlur = requireNativeComponent<ViewProps & { sourceId: string }>(name);

export function LockBlurView({ sourceId }: Readonly<{ sourceId: string }>) {
  // A JS-only update on an older binary still has a usable, opaque lock.
  if (!UIManager.hasViewManagerConfig(name)) return null;
  return <NativeLockBlur sourceId={sourceId} pointerEvents="none" style={StyleSheet.absoluteFill} />;
}
