import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import type { XlmQuotePort } from '@capabilities/valuation/xlmQuote';
import { NativeFiatEstimate } from '@features/valuation/NativeFiatEstimate';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import {
  prefersActivityFexShortcut,
  supportsActivityFexShortcut,
  type GeneralPreferences,
} from '@capabilities/preferences/generalPreferences';
import { ListRow } from '@ui/components';
import { SelectField } from '@ui/components/SelectField';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { SettingsToggleRow } from './SettingsToggleRow';
import { SettingsSubpage } from './SettingsSubpage';
import { createStyles } from './GeneralSettingsScreen.styles';
import { useGeneralPreferences } from './generalPreferences';

export function GeneralSettingsScreen({
  onBack,
  onOpenLanguage,
  onOpenTheme,
  quotes,
  active = true,
}: Readonly<{
  onBack(): void;
  onOpenLanguage(): void;
  onOpenTheme?: () => void;
  quotes?: XlmQuotePort;
  active?: boolean;
}>) {
  const { t, locale, locales, formatDate } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const { controller, preferences } = useGeneralPreferences();
  const [error, setError] = useState(false);
  const update = (patch: Partial<GeneralPreferences>) => {
    try {
      if (!controller) throw new Error('preferences-unavailable');
      controller.update(patch);
      setError(false);
    } catch {
      setError(true);
    }
  };
  return (
    <SettingsSubpage nativeID={lockFrostSurface['general-settings']} title={t('settings.general')} onBack={onBack}>
      <View style={styles.groups}>
        <NativeFiatEstimate quotes={quotes} amount="1" currency={preferences.currency} active={active}>
          {quote => (
            <>
              <View style={styles.card}>
                <ListRow
                  appearance="settings"
                  navigation
                  title={t('settings.theme')}
                  subtitle={t(`preferences.theme.${preferences.theme}`)}
                  onPress={onOpenTheme}
                  disabled={!controller}
                />
                <ListRow
                  appearance="settings"
                  navigation
                  title={t('settings.language')}
                  subtitle={locales.find(option => option.code === locale)?.localName ?? locale}
                  onPress={onOpenLanguage}
                />
                <View style={styles.currency}>
                  <SelectField
                    appearance="setting"
                    label={t('settings.currency')}
                    value={preferences.currency}
                    options={(['USD', 'EUR', 'CNY'] as const).map(currency => ({ value: currency, label: currency }))}
                    disabled={!controller}
                    onValueChange={currency => update({ currency })}
                  />
                </View>
                {quote ? (
                  <View style={styles.quote}>
                    <View style={styles.quoteHeader}>
                      <Text style={styles.quoteLabel}>{t('preferences.estimate')}</Text>
                      <Text style={styles.quoteAmount}>
                        1 XLM ≈ {{ USD: '$', EUR: '€', CNY: '¥' }[preferences.currency]} {quote.amount}
                      </Text>
                    </View>
                    <Text style={styles.quoteNote}>{t('preferences.quoteNote')}</Text>
                    <Text style={styles.quoteNote}>
                      {quote.source} · {formatDate(quote.updatedAt)}
                    </Text>
                  </View>
                ) : null}
              </View>
              {!quote ? <Text style={styles.note}>{t('preferences.quoteUnavailable')}</Text> : null}
            </>
          )}
        </NativeFiatEstimate>
        <View style={styles.card}>
          <SettingsToggleRow
            title={t('settings.haptic')}
            disabled={!controller}
            value={preferences.haptics}
            onValueChange={haptics => update({ haptics })}
          />
          <SettingsToggleRow
            title={t('settings.systemSeparators')}
            subtitle={t('preferences.separatorsNote')}
            disabled={!controller}
            value={preferences.systemSeparators}
            onValueChange={systemSeparators => update({ systemSeparators })}
          />
          <SettingsToggleRow
            title={t('settings.reserveDisplay')}
            last={!supportsActivityFexShortcut(locale)}
            disabled={!controller}
            value={preferences.reserveDisplay}
            onValueChange={reserveDisplay => update({ reserveDisplay })}
          />
          {supportsActivityFexShortcut(locale) ? (
            <SettingsToggleRow
              last
              title={t('settings.activityFexShortcut')}
              disabled={!controller}
              value={prefersActivityFexShortcut(locale, preferences.activityFexShortcut)}
              onValueChange={activityFexShortcut => update({ activityFexShortcut })}
            />
          ) : null}
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t('preferences.saveError')}
          </Text>
        ) : null}
      </View>
    </SettingsSubpage>
  );
}
