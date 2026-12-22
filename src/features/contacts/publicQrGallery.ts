import { createContext } from 'react';
import type { PublicQrGalleryResult } from '@capabilities/request/RequestScannerViewPort';

export type PublicGalleryOwner = Readonly<{
  isCurrent(): boolean;
  onResult(result: PublicQrGalleryResult): void;
}>;
export type OpenPublicGallery = (owner: PublicGalleryOwner) => (() => void) | undefined;
export const PublicQrGalleryContext = createContext<OpenPublicGallery | undefined>(undefined);

export function createPublicQrGallerySession(canPresent: () => boolean, show: (owner?: PublicGalleryOwner) => void) {
  let current: PublicGalleryOwner | undefined;
  function release(owner: PublicGalleryOwner) {
    if (current !== owner) return false;
    current = undefined;
    show();
    return true;
  }
  return {
    open(owner: PublicGalleryOwner) {
      if (current || !canPresent() || !owner.isCurrent()) return undefined;
      current = owner;
      show(owner);
      return () => {
        release(owner);
      };
    },
    finish(owner: PublicGalleryOwner, result: PublicQrGalleryResult) {
      if (!release(owner) || !canPresent() || !owner.isCurrent()) return;
      // Only public Stellar addresses cross into the originating form.
      owner.onResult(
        result.status === 'address' && !/^G[A-Z2-7]{55}$/.test(result.address) ? { status: 'invalid' } : result,
      );
    },
  };
}
