import React, { useMemo } from 'react';
import { AddAccountScreen } from '@features/accounts/AddAccountScreen';
import { useScopedCameraIngress, type CameraPermissionScope } from './cameraPermissionResume';

type Props = React.ComponentProps<typeof AddAccountScreen> & {
  cameraOrigin: 'home-watch-only' | 'settings-watch-only';
};

export function AddAccountCameraPermissionRoute({ cameraOrigin, ...props }: Props) {
  const { networkId } = props.dependencies;
  const origin = cameraOrigin === 'home-watch-only' ? 'home' : 'settings';
  const scope = useMemo((): CameraPermissionScope => ({ kind: cameraOrigin, networkId }), [cameraOrigin, networkId]);
  const secretScope = useMemo((): CameraPermissionScope => ({
    kind: 'account-import', mode: 'import-secret', networkId, origin,
  }), [networkId, origin]);
  const mnemonicScope = useMemo((): CameraPermissionScope => ({
    kind: 'account-import', mode: 'import-mnemonic', networkId, origin,
  }), [networkId, origin]);
  const scanner = props.scanner;
  const watchOnlyIngress = useScopedCameraIngress(scanner?.ingress, scope);
  const secretIngress = useScopedCameraIngress(scanner?.ingress, secretScope);
  const mnemonicIngress = useScopedCameraIngress(scanner?.ingress, mnemonicScope);
  return <AddAccountScreen {...props} scanner={scanner && watchOnlyIngress ? { ...scanner, ingress: watchOnlyIngress } : scanner}
    importCameraIngress={{ 'import-secret': secretIngress, 'import-mnemonic': mnemonicIngress }} />;
}
