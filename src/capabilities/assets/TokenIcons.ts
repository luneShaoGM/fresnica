import type { TokenAssetIdentity } from './TokenMetadataCache';

export const TOKEN_ICON_MEMORY_CAPACITY = 32;

export type TokenIconState = Readonly<{ enabled: boolean; revision: number; retryRevision: number }>;

export interface TokenIconPort {
  readonly available: boolean;
  getSnapshot(): TokenIconState;
  subscribe(callback: () => void): () => void;
  setEnabled(value: boolean): void;
  setReadable(value: boolean): void;
  readIcon(asset: TokenAssetIdentity): string | undefined;
  readDomain(asset: TokenAssetIdentity): string | undefined;
  readName?(asset: TokenAssetIdentity): string | undefined;
  rejectIcon(asset: TokenAssetIdentity, uri: string): void;
  loadIcon(asset: TokenAssetIdentity, signal: AbortSignal): Promise<string | undefined>;
  readCachedIcon?(asset: TokenAssetIdentity, signal: AbortSignal): Promise<string | undefined>;
  prefetchIcon?(asset: TokenAssetIdentity, signal: AbortSignal): Promise<void>;
  close(): void;
}
