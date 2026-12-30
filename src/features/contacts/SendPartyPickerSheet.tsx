import React from 'react';
import { ScrollView } from 'react-native';
import { BottomSheet } from '@ui/components';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { createStyles } from './styles';

export function SendPartyPickerSheet({ title, onClose, header, children }: React.PropsWithChildren<{
  title: string;
  onClose(): void;
  header: React.ReactNode;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  return (
    <BottomSheet animateUserClose presentationKey={title} visible onClose={onClose} closeLabel={t('common.close')} variant="picker" avoidAndroidKeyboard
      title={title} pickerFooterLabel={t('common.cancel')}>
      <ScrollView contentContainerStyle={styles.destinationContent} keyboardShouldPersistTaps="handled">
        {header}
        {children}
      </ScrollView>
    </BottomSheet>
  );
}
