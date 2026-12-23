import { create } from 'qrcode';

export const RECOVERY_QR_SIZE = 240;
const QUIET_ZONE_MODULES = 4;

export function createRecoveryQrPath(phrase: string): string {
  const modules = create(phrase, { errorCorrectionLevel: 'M' }).modules;
  const step = Math.floor(RECOVERY_QR_SIZE / (modules.size + 2 * QUIET_ZONE_MODULES));
  const inset = Math.floor((RECOVERY_QR_SIZE - step * modules.size) / 2);
  let path = '';
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) {
        path += `M${inset + col * step} ${inset + row * step}h${step}v${step}h-${step}z`;
      }
    }
  }
  return path;
}
