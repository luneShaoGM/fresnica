import React from 'react';
import { ScrollView, View } from 'react-native';
import { Screen } from '@ui/components';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { createStyles } from './SettingsSubpage.styles';

export function SettingsSubpage({
  title,
  nativeID,
  onBack,
  children,
  scrollable = true,
  action,
}: Readonly<{
  title: string;
  nativeID?: string;
  onBack: () => void;
  children: React.ReactNode;
  scrollable?: boolean;
  action?: Readonly<{ label: string; onPress: () => void; disabled?: boolean; icon?: React.ReactNode }>;
}>) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  return (
    <Screen nativeID={nativeID} scrollable={false} contentInset="none">
      <CenteredPageHeader title={title} backLabel={t('common.back')} onBack={onBack} action={action} />
      {scrollable ? (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill]}>{children}</View>
      )}
    </Screen>
  );
}
