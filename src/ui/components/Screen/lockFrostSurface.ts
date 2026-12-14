// IDs are attached only to the ordinary screen being drawn, not the navigator.
export const lockFrostSurface = {
  home: 'fresnica-frost-home',
  activity: 'fresnica-frost-activity',
  dapps: 'fresnica-frost-dapps',
  'settings-home': 'fresnica-frost-settings-home',
  'general-settings': 'fresnica-frost-general-settings',
  'language-settings': 'fresnica-frost-language-settings',
  'theme-settings': 'fresnica-frost-theme-settings',
  'privacy-settings': 'fresnica-frost-privacy-settings',
  terms: 'fresnica-frost-terms',
  about: 'fresnica-frost-about',
} as const;

export type LockFrostSurfaceId = (typeof lockFrostSurface)[keyof typeof lockFrostSurface];
