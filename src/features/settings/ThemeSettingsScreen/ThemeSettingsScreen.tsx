import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ThemeImageSelection } from '@capabilities/preferences/createThemeImageSelection';
import type { ThemeMode } from '@capabilities/preferences/generalPreferences';
import { Button } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { useThemedStyles } from '@ui/theme';
import { createAppearanceTheme } from '@ui/theme/appearanceTheme';
import { useLocalization } from '../../../locale';
import { SettingsSubpage } from '../SettingsSubpage';
import { useGeneralPreferences } from '../generalPreferences';
import { createStyles } from './styles';

const subscribeNothing = () => () => {};
const idle = Object.freeze({ busy: false, error: false });
const readIdle = () => idle;
type ThemeRouteProps = Readonly<{ active: boolean; selection?: ThemeImageSelection; onBack(): void }>;

export function ThemeSettingsScreen({
  active,
  selection,
  onBack,
  onOpenImageTheme,
}: ThemeRouteProps & Readonly<{ onOpenImageTheme: () => void }>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const { controller, preferences } = useGeneralPreferences();
  const [saveError, setSaveError] = useState(false);
  const select = (theme: ThemeMode) => {
    if (!active || !controller || selection?.getSnapshot().busy) return;
    try {
      selection?.cancel();
      controller.update({ theme });
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  };
  return (
    <SettingsSubpage nativeID={lockFrostSurface['theme-settings']} title={t('settings.theme')} onBack={onBack}>
      <View style={styles.card}>
        {(['light', 'dark', 'system', 'image'] as const).map(mode => {
          const image = mode === 'image';
          const selected = preferences.theme === mode;
          const label = image ? t('preferences.imageThemeTitle') : t(`preferences.theme.${mode}`);
          return (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected, disabled: !active || !controller }}
              disabled={!active || !controller}
              onPress={image ? onOpenImageTheme : () => select(mode)}
              style={({ pressed }) => [styles.row, image && styles.last, (pressed || !controller) && styles.muted]}
            >
              <Text style={[styles.rowLabel, selected && styles.current]}>{label}</Text>
              {image ? (
                <Text numberOfLines={1} style={styles.rowDetail}>
                  {t('preferences.imageThemeDetail')}
                </Text>
              ) : null}
              {selected ? <AppIcon name="check" size={18} color={styles.current.color} /> : null}
              {image ? <AppIcon name="chevronRight" size={18} color={styles.rowDetail.color} /> : null}
            </Pressable>
          );
        })}
      </View>
      {saveError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t('preferences.saveError')}
        </Text>
      ) : null}
    </SettingsSubpage>
  );
}

export function ImageThemeSettingsScreen({ active, selection, onBack }: ThemeRouteProps) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const { controller, preferences } = useGeneralPreferences();
  const state = useSyncExternalStore(selection?.subscribe ?? subscribeNothing, selection?.getSnapshot ?? readIdle);
  const [saveError, setSaveError] = useState(false);
  const palette = preferences.imagePalette;
  useEffect(() => {
    if (!active) selection?.cancel();
  }, [active, selection]);
  const pick = () => {
    if (active && !state.busy && controller) {
      setSaveError(false);
      return selection?.start();
    }
  };
  const activateSavedPalette = () => {
    if (!active || state.busy || !controller || !palette) return;
    try {
      selection?.cancel();
      controller.update({ theme: 'image' });
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  };
  return (
    <SettingsSubpage
      title={t('preferences.imageThemeTitle')}
      onBack={() => {
        selection?.cancel();
        onBack();
      }}
    >
      {palette ? (
        <>
          <View style={[styles.card, styles.swatchRow]}>
            <View accessible={false} style={[styles.swatch, { backgroundColor: palette.primary }]} />
            <View style={styles.swatchCopy}>
              <Text style={styles.heading}>{t('preferences.imageThemeColor')}</Text>
              <Text style={styles.caption}>{palette.primary.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.sectionTitle}>{t('preferences.imageThemePreview')}</Text>
          <View style={styles.previews}>
            {(['light', 'dark'] as const).map(mode => {
              const colors = createAppearanceTheme(mode === 'dark', palette).colors;
              return (
                <View
                  key={mode}
                  style={styles.previewColumn}
                  accessible
                  accessibilityLabel={t(`preferences.theme.${mode}`)}
                >
                  <View style={[styles.mini, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    <Text style={[styles.heading, { color: colors.textPrimary }]}>Fresnica</Text>
                    <View style={[styles.miniBalance, { backgroundColor: colors.surface }]}>
                      <Text style={[styles.caption, { color: colors.textPrimary }]}>XLM</Text>
                      <View style={[styles.dot, { backgroundColor: colors.actionPrimary }]} />
                    </View>
                    <Text
                      style={[
                        styles.miniAction,
                        { backgroundColor: colors.actionPrimary, color: colors.onActionPrimary },
                      ]}
                    >
                      {t('home.asset.send')}
                    </Text>
                  </View>
                  <Text style={[styles.caption, styles.center]}>{t(`preferences.theme.${mode}`)}</Text>
                </View>
              );
            })}
          </View>
        </>
      ) : (
        <View style={styles.empty}>
          <AppIcon name="plus" size={28} color={styles.caption.color} />
          <Text style={[styles.caption, styles.center]}>{t('preferences.imageThemeEmpty')}</Text>
        </View>
      )}
      <Text style={styles.note}>{t('preferences.imageNote')}</Text>
      <Button
        label={t(palette ? 'preferences.imageThemeChooseAgain' : 'preferences.pickImage')}
        variant={palette ? 'secondary' : 'primary'}
        disabled={!active || !controller || !selection}
        loading={state.busy}
        onPress={pick}
      />
      {palette && preferences.theme !== 'image' ? (
        <Button
          label={t('preferences.imageThemeUseSaved')}
          disabled={!active || !controller || state.busy}
          onPress={activateSavedPalette}
        />
      ) : null}
      {state.error || saveError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t('preferences.imageError')}
        </Text>
      ) : null}
    </SettingsSubpage>
  );
}
