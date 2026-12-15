import {
  createGeneralPreferences,
  DEFAULT_GENERAL_PREFERENCES,
  homeBalancesHidden,
  paletteFromSamples,
  prefersActivityFexShortcut,
  supportsActivityFexShortcut,
  validateGeneralPreferences,
} from '../generalPreferences';
it('persists validated preferences, publishes after save, and restores them', () => {
  let stored: unknown;
  const save = jest.fn(value => {
    stored = value;
  });
  const preferences = createGeneralPreferences({ load: () => stored, save });
  const changed = jest.fn();
  preferences.subscribe(changed);
  preferences.update({ theme: 'dark', currency: 'CNY', haptics: false });
  expect(changed).toHaveBeenCalledTimes(1);
  expect(createGeneralPreferences({ load: () => stored, save }).getSnapshot()).toMatchObject({
    theme: 'dark',
    currency: 'CNY',
    haptics: false,
  });
});
it('keeps previous values if saving fails and refuses late retired writes', () => {
  const failed = createGeneralPreferences({
    load: () => undefined,
    save: () => {
      throw new Error('disk');
    },
  });
  expect(() => failed.update({ theme: 'dark' })).toThrow();
  expect(failed.getSnapshot()).toBe(DEFAULT_GENERAL_PREFERENCES);
  const save = jest.fn();
  const retired = createGeneralPreferences({ load: () => undefined, save }, () => {
    throw new Error('retired');
  });
  expect(() => retired.update({ currency: 'EUR' })).toThrow();
  expect(save).not.toHaveBeenCalled();
});
it('falls back on corrupt public preferences and rejects invalid palettes and enums', () => {
  expect(createGeneralPreferences({ load: () => '{broken}', save: jest.fn() }).getSnapshot()).toBe(
    DEFAULT_GENERAL_PREFERENCES,
  );
  for (const patch of [
    { theme: 'image' },
    { theme: 'unknown' },
    { currency: 'SSECRET' },
    { haptics: 'yes' },
    { imagePalette: { primary: 'url(red)', secondary: '#000000' } },
  ])
    expect(() => validateGeneralPreferences({ ...DEFAULT_GENERAL_PREFERENCES, ...patch })).toThrow();
});
it('keeps only the local palette, never image paths or data', () => {
  const palette = paletteFromSamples(['#111111', '#da5060', '#aaaaaa']);
  expect(palette).toEqual({ primary: '#DA5060', secondary: '#111111' });
  expect(
    validateGeneralPreferences({
      ...DEFAULT_GENERAL_PREFERENCES,
      theme: 'image',
      imagePalette: palette,
      path: '/private/photo.jpg',
    }),
  ).not.toHaveProperty('path');
  expect(() => paletteFromSamples(['file:///private/photo.jpg'])).toThrow();
});

it.each(['zh', 'zh-TW'])('defaults to FEX only for supported Chinese locales: %s', locale => {
  expect(supportsActivityFexShortcut(locale)).toBe(true);
  expect(prefersActivityFexShortcut(locale)).toBe(true);
  expect(prefersActivityFexShortcut(locale, true)).toBe(true);
  expect(prefersActivityFexShortcut(locale, false)).toBe(false);
});
it.each(['en', 'en-AU', 'ja', 'fr', 'tr'])('keeps Activity in other locales even with an override: %s', locale => {
  expect(supportsActivityFexShortcut(locale)).toBe(false);
  expect(prefersActivityFexShortcut(locale)).toBe(false);
  expect(prefersActivityFexShortcut(locale, true)).toBe(false);
});
it('preserves old preferences and persists the explicit FEX choice without overwriting other settings', () => {
  let stored: unknown = { ...DEFAULT_GENERAL_PREFERENCES, currency: 'CNY', haptics: false };
  const store = {
    load: () => stored,
    save: (value: unknown) => {
      stored = value;
    },
  };
  const preferences = createGeneralPreferences(store);
  expect(preferences.getSnapshot().activityFexShortcut).toBeUndefined();
  preferences.update({ activityFexShortcut: false });
  preferences.update({ theme: 'dark' });
  const restored = createGeneralPreferences(store);
  expect(restored.getSnapshot()).toMatchObject({
    activityFexShortcut: false,
    currency: 'CNY',
    haptics: false,
    theme: 'dark',
  });
  expect(prefersActivityFexShortcut('en', restored.getSnapshot().activityFexShortcut)).toBe(false);
  expect(prefersActivityFexShortcut('zh-TW', restored.getSnapshot().activityFexShortcut)).toBe(false);
  restored.update({ activityFexShortcut: true });
  expect(createGeneralPreferences(store).getSnapshot().activityFexShortcut).toBe(true);
  expect(() => validateGeneralPreferences({ ...DEFAULT_GENERAL_PREFERENCES, activityFexShortcut: 'true' })).toThrow();
});

it('preserves the Home display choice across old preferences, reload and unrelated updates', () => {
  let value: unknown = { ...DEFAULT_GENERAL_PREFERENCES, haptics: false };
  const store = { load: () => value, save: (next: unknown) => { value = next; } };
  const controller = createGeneralPreferences(store);
  expect(controller.getSnapshot().discreetHome).toBeUndefined();
  controller.update({ discreetHome: true });
  const restored = createGeneralPreferences(store);
  restored.update({ reserveDisplay: false });
  expect(restored.getSnapshot()).toMatchObject({ discreetHome: true, haptics: false, reserveDisplay: false });
  restored.update({ discreetHome: false });
  expect(createGeneralPreferences(store).getSnapshot().discreetHome).toBe(false);
  expect(() => validateGeneralPreferences({ ...DEFAULT_GENERAL_PREFERENCES, discreetHome: 'true' })).toThrow();
});

it('preserves hidden legacy installs and persists the amount-only override independently', () => {
  let value: unknown = { ...DEFAULT_GENERAL_PREFERENCES, discreetHome: true };
  const store = { load: () => value, save: (next: unknown) => { value = next; } };
  const controller = createGeneralPreferences(store);
  expect(homeBalancesHidden(controller.getSnapshot())).toBe(true);
  controller.update({ hideHomeBalances: false });
  const reopened = createGeneralPreferences(store);
  expect(homeBalancesHidden(reopened.getSnapshot())).toBe(false);
  expect(reopened.getSnapshot().discreetHome).toBe(true);
  reopened.update({ hideHomeBalances: true, discreetHome: false });
  expect(homeBalancesHidden(createGeneralPreferences(store).getSnapshot())).toBe(true);
});

it('retains the prior hidden state if an amount-only preference cannot be saved', () => {
  const controller = createGeneralPreferences({
    load: () => ({ ...DEFAULT_GENERAL_PREFERENCES, discreetHome: true }),
    save: () => { throw new Error('store-unavailable'); },
  });
  const changed = jest.fn();
  controller.subscribe(changed);
  expect(() => controller.update({ hideHomeBalances: false })).toThrow('store-unavailable');
  expect(homeBalancesHidden(controller.getSnapshot())).toBe(true);
  expect(changed).not.toHaveBeenCalled();
});
