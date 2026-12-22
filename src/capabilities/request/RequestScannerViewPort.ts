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
