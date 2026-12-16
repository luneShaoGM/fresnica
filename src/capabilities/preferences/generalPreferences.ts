import { validateAccountFavoriteAssetKeys, validateFavoriteAssetKeys, type AccountFavoriteAssetKeys, type FavoriteAssetKeys } from './assetFavorites';

export type ThemeMode = 'light' | 'dark' | 'system' | 'image';
export type ImagePalette = Readonly<{ primary: string; secondary: string }>;
export type GeneralPreferences = Readonly<{
  theme: ThemeMode;
  imagePalette?: ImagePalette;
  currency: 'USD' | 'EUR' | 'CNY';
  haptics: boolean;
  systemSeparators: boolean;
  reserveDisplay: boolean;
  activityFexShortcut?: boolean;
  discreetHome?: boolean;
  hideHomeBalances?: boolean;
  /** Legacy network-only marks have no recorded owner; retain for downgrade, never use as account defaults. */
  favoriteAssetKeys?: FavoriteAssetKeys;
  accountFavoriteAssetKeys?: AccountFavoriteAssetKeys;
}>;
export const DEFAULT_GENERAL_PREFERENCES: GeneralPreferences = Object.freeze({
  theme: 'system',
  currency: 'USD',
  haptics: true,
  systemSeparators: true,
  reserveDisplay: true,
});
// Previously saved privacy choices hide both addresses and balances until the user explicitly changes amounts.
export function homeBalancesHidden(preferences?: Pick<GeneralPreferences, 'hideHomeBalances' | 'discreetHome'>): boolean {
  return preferences?.hideHomeBalances ?? (preferences?.discreetHome === true);
}
export function supportsActivityFexShortcut(locale: string): boolean {
  return locale === 'zh' || locale === 'zh-TW';
}

export function prefersActivityFexShortcut(locale: string, preference?: boolean): boolean {
  return supportsActivityFexShortcut(locale) && (preference ?? true);
}

export interface GeneralPreferenceStore {
  load(): unknown;
  save(value: GeneralPreferences): void;
}
export type GeneralPreferenceController = ReturnType<typeof createGeneralPreferences>;

/** The two address controls use one write path, independently of amount privacy. */
export function setHomeAddressesHidden(
  controller: Pick<GeneralPreferenceController, 'getSnapshot' | 'update'>,
  hidden: boolean,
): void {
  const current = controller.getSnapshot();
  // A legacy snapshot may still inherit balance privacy from the old combined switch.
  controller.update(current.hideHomeBalances === undefined
    ? { discreetHome: hidden, hideHomeBalances: homeBalancesHidden(current) }
    : { discreetHome: hidden });
}
const hex = /^#[0-9a-f]{6}$/i;
export function validateGeneralPreferences(raw: unknown): GeneralPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid-preferences');
  const value = raw as Record<string, unknown>;
  if (
    !['light', 'dark', 'system', 'image'].includes(String(value.theme)) ||
    !['USD', 'EUR', 'CNY'].includes(String(value.currency)) ||
    typeof value.haptics !== 'boolean' ||
    typeof value.systemSeparators !== 'boolean' ||
    typeof value.reserveDisplay !== 'boolean'
  )
    throw new Error('invalid-preferences');
  if (value.activityFexShortcut !== undefined && typeof value.activityFexShortcut !== 'boolean')
    throw new Error('invalid-preferences');
  if (value.discreetHome !== undefined && typeof value.discreetHome !== 'boolean')
    throw new Error('invalid-preferences');
  let imagePalette: ImagePalette | undefined;
  if (value.imagePalette !== undefined) {
    const palette = value.imagePalette as Record<string, unknown> | null;
    if (
      !palette ||
      typeof palette.primary !== 'string' ||
      !hex.test(palette.primary) ||
      typeof palette.secondary !== 'string' ||
      !hex.test(palette.secondary)
    )
      throw new Error('invalid-palette');
    imagePalette = Object.freeze({
      primary: palette.primary.toUpperCase(),
      secondary: palette.secondary.toUpperCase(),
    });
  }
  if (value.theme === 'image' && !imagePalette) throw new Error('image-palette-required');
  const accountFavoriteAssetKeys = validateAccountFavoriteAssetKeys(value.accountFavoriteAssetKeys);
  const favoriteAssetKeys = validateFavoriteAssetKeys(value.favoriteAssetKeys);
  return Object.freeze({
    theme: value.theme as ThemeMode,
    currency: value.currency as GeneralPreferences['currency'],
    haptics: value.haptics,
    systemSeparators: value.systemSeparators,
    reserveDisplay: value.reserveDisplay as boolean,
    ...(typeof value.discreetHome === 'boolean' ? { discreetHome: value.discreetHome } : {}),
    ...(typeof value.hideHomeBalances === 'boolean' ? { hideHomeBalances: value.hideHomeBalances } : {}),
    ...(imagePalette ? { imagePalette } : {}),
    ...(accountFavoriteAssetKeys ? { accountFavoriteAssetKeys } : {}),
    ...(favoriteAssetKeys ? { favoriteAssetKeys } : {}),
    ...(typeof value.activityFexShortcut === 'boolean' ? { activityFexShortcut: value.activityFexShortcut } : {}),
  });
}
export function paletteFromSamples(raw: unknown): ImagePalette {
  if (
    !Array.isArray(raw) ||
    !raw.length ||
    raw.length > 32 ||
    raw.some(color => typeof color !== 'string' || !hex.test(color))
  )
    throw new Error('invalid-palette-samples');
  const colors = raw as string[];
  const saturation = (color: string) => {
    const channels = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    return Math.max(...channels) - Math.min(...channels);
  };
  const primary = [...colors].sort((a, b) => saturation(b) - saturation(a))[0]!;
  return Object.freeze({
    primary: primary.toUpperCase(),
    secondary: (colors.find(color => color.toUpperCase() !== primary.toUpperCase()) ?? primary).toUpperCase(),
  });
}
export function createGeneralPreferences(store: GeneralPreferenceStore, assertOpen: () => void = () => {}) {
  let closed = false;
  let snapshot = DEFAULT_GENERAL_PREFERENCES;
  try {
    const stored = store.load();
    if (stored !== undefined) snapshot = validateGeneralPreferences(stored);
  } catch {
    /* Invalid public preferences cannot block access to the wallet. */
  }
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(patch: Partial<GeneralPreferences>) {
      if (closed) throw new Error('preferences-retired');
      assertOpen();
      const next = validateGeneralPreferences({ ...snapshot, ...patch });
      store.save(next);
      snapshot = next;
      listeners.forEach(listener => listener());
    },
    close() {
      closed = true;
      listeners.clear();
    },
  };
}
