import { NativeModules, Platform } from 'react-native';

import type { RequestCameraPermissionState } from '@capabilities/request/RequestIngressPort';

type NativeCameraPermission = Readonly<{
  requestCameraPrompt?: () => Promise<{ status?: string; canRestore?: boolean }>;
}>;

function bridge() {
  return Platform.OS === 'android' ? NativeModules.RequestPhotoQr as NativeCameraPermission | undefined : undefined;
}

export function supportsCameraPermissionResume(): boolean {
  return typeof bridge()?.requestCameraPrompt === 'function';
}

export async function requestCameraPermissionPrompt(): Promise<{
  status: RequestCameraPermissionState;
  canRestore: boolean;
}> {
  const native = bridge();
  if (typeof native?.requestCameraPrompt !== 'function') {
    throw new Error('request-camera-permission-failed');
  }
  const result = await native.requestCameraPrompt();
  if (result.status !== 'granted' && result.status !== 'denied' && result.status !== 'blocked') {
    throw new Error('request-camera-permission-failed');
  }
  return { status: result.status, canRestore: result.canRestore === true };
}
