import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import React from 'react';
import {Pressable, ScrollView, Text, View} from 'react-native';

import {Screen} from '@ui/components';
import {AppIcon} from '@ui/components/AppIcon';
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
        <View style={styles.card}>
          {sortedLocales.map((option, index) => {
            const selected = option.code === locale;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{selected}}
                accessibilityHint={option.translated ? undefined : t('language.fallback')}
                key={option.code}
                onPress={() => setLocale(option.code)}
                style={({pressed}) => [styles.row, index === sortedLocales.length - 1 ? styles.last : undefined, pressed ? styles.pressed : undefined]}>
                <View style={styles.labelColumn}>
                  <Text style={[styles.localName, selected ? styles.current : undefined]}>{option.localName}</Text>
                  <Text style={styles.englishName}>
                    {option.englishName} · {option.code}
                  </Text>
                </View>
                {selected ? <AppIcon name="check" size={18} color={styles.current.color} /> : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </Screen>
  );
}
