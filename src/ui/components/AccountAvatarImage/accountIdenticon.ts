import { createAvatar } from '@dicebear/core';
import * as identicon from '@dicebear/identicon';

import { accountIdenticonPalette } from '@ui/theme/accountIdenticonPalette';

// Appearance is part of the cache key, never part of the public-address seed.
const cache = new Map<string, string>();
export function accountIdenticon(seed: string, background: string): string | undefined {
  if (!/^(?:G[A-Z2-7]{55}|M[A-Z2-7]{68})$/.test(seed)) return undefined;
  const key = background + ':' + seed;
  const cached = cache.get(key);
  if (cached) return cached;
  const xml = createAvatar(identicon, {
    seed,
    rowColor: accountIdenticonPalette(background),
    backgroundColor: ['transparent'],
    clip: true,
    // The shared native frame supplies the theme background and final silhouette.
    radius: 0,
  })
    .toString()
    .replace(/<metadata\b[^>]*>[\s\S]*?<\/metadata>/g, '')
    .replace(/\s+shape-rendering=(["'])crispEdges\1/g, '');
  cache.set(key, xml);
  if (cache.size > 128) cache.delete(cache.keys().next().value!);
  return xml;
}
