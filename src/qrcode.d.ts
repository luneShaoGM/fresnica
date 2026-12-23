declare module 'qrcode' {
  export function create(
    text: string,
    options: Readonly<{ errorCorrectionLevel: 'M' }>,
  ): Readonly<{ modules: Readonly<{ size: number; get(row: number, column: number): number }> }>;
}
