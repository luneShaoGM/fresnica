import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';

import { AppIcon } from '../AppIcon';
import { AppModal } from '../AppModal';
import { createStyles } from './styles';

export type BottomSheetProps = React.PropsWithChildren<
  Readonly<{
    visible: boolean;
    onClose: () => void;
    closeLabel?: string;
    avoidAndroidKeyboard?: boolean;
    variant?: 'standard' | 'picker';
    swipeHeader?: React.ReactNode;
    pickerChrome?: Readonly<{ title: string; cancelLabel: string }>;
  }>
>;

export function BottomSheet({
  visible,
  onClose,
  closeLabel = 'Close',
  avoidAndroidKeyboard = false,
  variant = 'standard',
  swipeHeader,
  pickerChrome,
  children,
}: BottomSheetProps): React.JSX.Element {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();

  return (
    <AppModal
      animationType="slide"
      avoidAndroidKeyboard={avoidAndroidKeyboard}
      closeLabel={closeLabel}
      dragDismissLabel={t('common.dragDownToClose')}
      onRequestClose={onClose}
      presentation="sheet"
      sheetBackground={variant === 'picker' ? 'surface' : 'background'}
      sheetPreset={variant}
      swipeHeader={swipeHeader}
      swipeToDismiss
      visible={visible}
    >
      <View style={variant === 'picker' ? styles.pickerPanel : styles.panel}>
        {variant === 'picker' && pickerChrome ? (
          <KeyboardAvoidingView style={styles.pickerLayout} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.pickerHeader}>
              <Text accessibilityRole="header" style={styles.pickerTitle}>
                {pickerChrome.title}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={closeLabel}
                onPress={onClose}
                style={({ pressed }) => [styles.pickerClose, pressed && styles.pickerPressed]}
              >
                <AppIcon name="close" />
              </Pressable>
            </View>
            {children}
            <View style={styles.pickerFooter}>
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                style={({ pressed }) => [styles.pickerCancel, pressed && styles.pickerPressed]}
              >
                <Text style={styles.pickerCancelText}>{pickerChrome.cancelLabel}</Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        ) : (
          children
        )}
      </View>
    </AppModal>
  );
}
