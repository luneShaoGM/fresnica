export type RequestScannerViewProps = Readonly<{
  active: boolean;
  torchEnabled: boolean;
  onCode: (value: string) => void;
  onError: () => void;
}>;

export type PublicQrGalleryResult =
  | Readonly<{ status: 'address'; address: string }>
  | Readonly<{ status: 'cancelled' | 'empty' | 'error' | 'invalid' }>;

export type PublicQrGalleryViewProps = Readonly<{
  active: boolean;
  onResult: (result: PublicQrGalleryResult) => void;
}>;

export type RecoveryQrKind = 'mnemonic' | 'secret';
export type RecoveryQrGalleryResult =
  | Readonly<{ status: 'recovery'; value: string }>
  | Readonly<{ status: 'cancelled' | 'empty' | 'error' | 'invalid' }>;
export type RecoveryQrGalleryViewProps = Readonly<{
  active: boolean;
  kind: RecoveryQrKind;
  isCurrent(): boolean;
  onResult(result: RecoveryQrGalleryResult): void;
}>;
