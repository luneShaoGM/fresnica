import { createContext } from 'react';
import type { PublicQrGalleryResult, RecoveryQrGalleryResult, RecoveryQrKind } from '@capabilities/request/RequestScannerViewPort';

export type PublicGalleryOwner = Readonly<{
  isCurrent(): boolean;
  onResult(result: PublicQrGalleryResult): void;
}>;
type Retire = (() => void) | undefined;
export type RecoveryGalleryOwner = Readonly<{
  kind: RecoveryQrKind;
  isCurrent(): boolean;
  onResult(result: RecoveryQrGalleryResult): void;
}>;
export type GalleryOwner = PublicGalleryOwner | RecoveryGalleryOwner;
export type OpenPublicGallery = ((owner: PublicGalleryOwner) => Retire) &
  { openRecovery?: (owner: RecoveryGalleryOwner) => Retire };
export const PublicQrGalleryContext = createContext<OpenPublicGallery | undefined>(undefined);

export function createPublicQrGallerySession(canPresent: () => boolean, show: (owner?: GalleryOwner) => void) {
  let current: GalleryOwner | undefined;
  function release(owner: GalleryOwner) {
    if (current !== owner) return false;
    current = undefined;
    show();
    return true;
  }
  return {
    isCurrent(owner: GalleryOwner) { return current === owner && canPresent() && owner.isCurrent(); },
    open(owner: GalleryOwner) {
      if (current || !canPresent() || !owner.isCurrent()) return undefined;
      current = owner;
      show(owner);
      return () => {
        release(owner);
      };
    },
    finish(owner: GalleryOwner, result: PublicQrGalleryResult | RecoveryQrGalleryResult) {
      if (!release(owner) || !canPresent() || !owner.isCurrent()) return;
      if ('kind' in owner) {
        owner.onResult(result.status === 'address' ||
          (result.status === 'recovery' && (typeof result.value !== 'string' || result.value.length > 1024))
          ? { status: 'invalid' } : result);
        return;
      }
      if (result.status === 'recovery') { owner.onResult({ status: 'invalid' }); return; }
      owner.onResult(
        result.status === 'address' && !/^G[A-Z2-7]{55}$/.test(result.address) ? { status: 'invalid' } : result,
      );
    },
  };
}
