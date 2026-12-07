import {
  createLocalization,
  LOCALE_DESCRIPTORS,
  resolveLocale,
} from '..';

describe('localization', () => {
  it('preserves Stellar canonical locale inventory and compatibility aliases', () => {
    const codes = LOCALE_DESCRIPTORS.map(locale => locale.code);

    for (const code of [
      'af',
      'ar',
      'bn-BD',
      'en-AU',
      'es-419',
      'gl-ES',
      'hi-IN',
      'no-NO',
      'pt-BR',
      'ta-IN',
      'te-IN',
      'zh',
      'zh-TW',
    ]) {
      expect(codes).toContain(code);
    }

    expect(resolveLocale('zh_CN')).toBe('zh');
    expect(resolveLocale('es_MX')).toBe('es-419');
    expect(resolveLocale('iw-IL')).toBe('he');
    expect(resolveLocale('en-US')).toBe('en');
  });

  it('falls back from an unsupported regional locale to its base language, then English', () => {
    expect(resolveLocale('fr-CA')).toBe('fr');
    expect(resolveLocale('xx-YY')).toBe('en');
  });

  it('falls back per translation key while preserving the selected locale', () => {
    const french = createLocalization('fr');
    expect(french.locale).toBe('fr');
    expect(french.t('nav.home')).toBe('Home');

    const simplifiedChinese = createLocalization('zh-CN');
    expect(simplifiedChinese.locale).toBe('zh');
    expect(simplifiedChinese.t('nav.home')).toBe('首页');
  });

  it('interpolates and pluralizes account counts', () => {
    const english = createLocalization('en');
    expect(english.tPlural('settings.accountCount', 1)).toBe('1 account');
    expect(english.tPlural('settings.accountCount', 2)).toBe('2 accounts');
  });

  it('pluralizes without Intl.PluralRules', () => {
    const intl = Intl as typeof Intl & {PluralRules?: unknown};
    const original = intl.PluralRules;
    Reflect.deleteProperty(intl, 'PluralRules');

    try {
      const english = createLocalization('en');
      expect(english.tPlural('settings.accountCount', 1)).toBe('1 account');
      expect(english.tPlural('settings.accountCount', 2)).toBe('2 accounts');

      const chinese = createLocalization('zh');
      expect(chinese.tPlural('settings.accountCount', 1)).toBe('1 个账户');
      expect(chinese.tPlural('settings.accountCount', 2)).toBe('2 个账户');
    } finally {
      intl.PluralRules = original;
    }
  });

  it('formats decimal strings without converting wallet values through floating point', () => {
    const german = createLocalization('de');
    expect(german.formatNumber('1234567.890000')).toBe('1.234.567,89');
    expect(german.formatNumber('9999999999999999.123456789', 8)).toBe(
      '9.999.999.999.999.999,12345678',
    );
  });

  it('keeps string-precise localized values when Hermes omits NumberFormat.formatToParts', () => {
    const samples = [
      { locale: 'en', value: '9999999999999999.123456789', precision: 8 },
      { locale: 'de', value: '-1234567.890000', precision: 8 },
      { locale: 'fr', value: '+1234567.0000001', precision: 7 },
      { locale: 'zh', value: '1234567.5000000', precision: 7 },
      { locale: 'zh-TW', value: '0001234567.5000000', precision: 8 },
      { locale: 'ar', value: '1234567.8900000', precision: 7 },
      { locale: 'hi-IN', value: '1234567.8900000', precision: 7 },
      { locale: 'en', value: '-1000.9999999', precision: 0 },
      { locale: 'en', value: 'not-an-amount', precision: 8 },
    ];
    const expected = samples.map(({ locale, value, precision }) =>
      createLocalization(locale).formatNumber(value, precision),
    );
    const prototype = Intl.NumberFormat.prototype;
    const original = Object.getOwnPropertyDescriptor(prototype, 'formatToParts');
    Object.defineProperty(prototype, 'formatToParts', {
      configurable: true,
      value: undefined,
    });

    try {
      expect(typeof prototype.formatToParts).toBe('undefined');
      samples.forEach(({ locale, value, precision }, index) => {
        expect(createLocalization(locale).formatNumber(value, precision)).toBe(expected[index]);
      });
      expect(createLocalization('en').formatNumber('9999999999999999.123456789', 8)).toBe(
        '9,999,999,999,999,999.12345678',
      );
      expect(createLocalization('de').formatNumber('-1234567.890000')).toBe('-1.234.567,89');
    } finally {
      if (original) {
        Object.defineProperty(prototype, 'formatToParts', original);
      } else {
        Reflect.deleteProperty(prototype, 'formatToParts');
      }
    }
  });

  it('marks only migrated Fresnica dictionaries as translated', () => {
    const locales = createLocalization('en').locales;
    expect(locales.find(locale => locale.code === 'en')?.translated).toBe(true);
    expect(locales.find(locale => locale.code === 'zh')?.translated).toBe(true);
    expect(locales.find(locale => locale.code === 'zh-TW')?.translated).toBe(true);
    expect(locales.find(locale => locale.code === 'fr')?.translated).toBe(false);
  });
});

it('can choose device number separators independently of UI language without floating-point loss', () => {
  expect(createLocalization('en', 'de').formatNumber('9007199254740993.1234567', 7)).toBe('9.007.199.254.740.993,1234567');
  expect(createLocalization('de', 'en').formatNumber('1234.5000000', 7)).toBe('1,234.5');
});

it.each([
  ['en', 'Enter in USD'],
  ['zh', '按 USD 输入'],
  ['zh-TW', '以 USD 輸入'],
])('interpolates every Request fiat label in %s', (locale, open) => {
  const { t } = createLocalization(locale);
  const labels = [
    t('request.fiat.open', { currency: 'USD' }),
    t('request.fiat.input', { currency: 'USD' }),
    t('request.fiat.rate', { currency: 'USD', rate: '0.375' }),
    t('request.fiat.preview', { amount: '4.2500000' }),
  ];
  expect(labels[0]).toBe(open);
  expect(labels[1]).toContain('USD');
  expect(labels[2]).toContain('0.375 USD');
  expect(labels[3]).toContain('4.2500000 XLM');
  expect(labels.join(' ')).not.toMatch(/[{}]/);
});
