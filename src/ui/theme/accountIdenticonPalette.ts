import { parseHexColor, relativeLuminance } from './createAppTheme';

// Preserve the hue order of DiceBear identicon 9.4.3; changing it would reassign
// established accounts' colors. Only adjust shades that blend into the actual tile.
const rowColors = [
  'e53935', 'ffb300', '1e88e5', '546e7a', '6d4c41', '00acc1', 'f4511e',
  '5e35b1', '43a047', '757575', '3949ab', '039be5', '7cb342', 'c0ca33',
  'fb8c00', 'd81b60', '8e24aa', '00897b', 'fdd835',
];
let cached: { background: string; colors: string[] } | undefined;

export function accountIdenticonPalette(background: string): string[] {
  if (cached?.background === background) return cached.colors;
  const tile = parseHexColor(background);
  if (!tile) return rowColors;
  const luminance = relativeLuminance(tile);
  const endpoint = luminance > 0.179 ? 0 : 255;
  const colors = rowColors.map(color => {
    const [r, g, b] = parseHexColor('#' + color)!;
    for (let step = 0; step <= 10; step++) {
      const mix = (value: number) => Math.round(value + (endpoint - value) * step / 10);
      const rgb = [mix(r), mix(g), mix(b)] as const;
      const ink = relativeLuminance(rgb);
      if ((Math.max(ink, luminance) + 0.05) / (Math.min(ink, luminance) + 0.05) >= 4.5) {
        return rgb.map(channel => channel.toString(16).padStart(2, '0')).join('');
      }
    }
    return endpoint === 0 ? '000000' : 'ffffff';
  });
  cached = { background, colors };
  return colors;
}
