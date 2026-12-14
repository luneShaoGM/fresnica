import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import React from 'react';
import {Pressable, ScrollView, Text, View} from 'react-native';

import {Screen} from '@ui/components';
import {CenteredPageHeader} from '@ui/components/CenteredPageHeader/CenteredPageHeader';

import {useLocalization} from '../../locale';
import {useThemedStyles} from '../../ui/theme';
import {createStyles} from './LanguageSettingsScreen.styles';

type Props = Readonly<{
  onBack: () => void;
}>;

export function LanguageSettingsScreen({onBack}: Props) {
  const {locale, locales, setLocale, t} = useLocalization();
  const styles = useThemedStyles(createStyles);
  const sortedLocales = [...locales].sort((left, right) =>
    left.englishName.localeCompare(right.englishName),
  );

  return (
    <Screen nativeID={lockFrostSurface['language-settings']} scrollable={false} contentInset="none">
      <CenteredPageHeader title={t('language.title')} backLabel={t('common.back')} onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {locales.find(option => option.code === locale)?.translated === false ? (
          <Text style={styles.note}>{t('language.fallbackNote')}</Text>
        ) : null}
        {sortedLocales.map(option => {
          const selected = option.code === locale;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{selected}}
              key={option.code}
              onPress={() => setLocale(option.code)}
              style={({pressed}) => [styles.row, pressed ? styles.pressed : undefined]}>
              <View style={styles.labelColumn}>
                <Text style={styles.localName}>{option.localName}</Text>
                <Text style={styles.englishName}>
                  {option.englishName} · {option.code}
                </Text>
              </View>
              <View style={styles.statusColumn}>
                {selected ? <Text style={styles.current}>{t('language.current')}</Text> : null}
                <Text style={option.translated ? styles.translated : styles.fallback}>
                  {t(option.translated ? 'language.translated' : 'language.fallback')}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
