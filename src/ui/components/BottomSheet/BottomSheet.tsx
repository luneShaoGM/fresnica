import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';

import { AppIcon, type AppIconName } from '../AppIcon';
import { AppModal } from '../AppModal';
import { createStyles } from './styles';

export type BottomSheetProps = React.PropsWithChildren<
  Readonly<{
    visible: boolean;
    onClose: () => void;
    onDismiss?: () => void;
    title?: string;
    closeDisabled?: boolean;
    headerActions?: readonly Readonly<{ icon: AppIconName; label: string; onPress: () => void; disabled?: boolean }>[];
    closeLabel?: string;
    avoidAndroidKeyboard?: boolean;
    variant?: 'standard' | 'picker' | 'content';
    swipeHeader?: React.ReactNode;
    pickerChrome?: Readonly<{ title: string; cancelLabel: string }>;
  }>
>;

export function BottomSheet({
  visible,
  onClose,
  onDismiss,
  title,
  closeDisabled = false,
  headerActions = [],
  closeLabel = 'Close',
  avoidAndroidKeyboard = false,
  variant = 'standard',
  swipeHeader,
  pickerChrome,
  children,
}: BottomSheetProps): React.JSX.Element {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  const header = title ? (
    <View style={styles.pickerHeader}>
      <Text accessibilityRole="header" style={styles.pickerTitle}>{title}</Text>
      {[
        ...headerActions,
        { icon: 'close' as const, label: closeLabel, onPress: onClose, disabled: closeDisabled },
      ].map(action => (
        <Pressable
          key={action.label}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityState={{ disabled: Boolean(action.disabled) }}
          disabled={action.disabled}
          onPress={action.onPress}
          style={({ pressed }) => [styles.pickerClose, pressed && styles.pickerPressed]}
        >
          <AppIcon name={action.icon} />
        </Pressable>
      ))}
    </View>
  ) : undefined;

  return (
    <AppModal
      animationType="slide"
      avoidAndroidKeyboard={avoidAndroidKeyboard}
      closeLabel={closeLabel}
      contentSized={variant === 'content'}
      dragDismissLabel={t('common.dragDownToClose')}
      onRequestClose={onClose}
      onDismiss={onDismiss}
      presentation="sheet"
      sheetBackground={variant === 'standard' ? 'background' : 'surface'}
      sheetPreset={variant === 'content' ? 'standard' : variant}
      swipeHeader={header ?? swipeHeader}
      swipeToDismiss
      visible={visible}
    >
      <View style={variant === 'picker' ? styles.pickerPanel : variant === 'content' ? styles.contentPanel : styles.panel}>
        {variant === 'picker' && pickerChrome ? (
          <View style={styles.pickerLayout}>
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
          </View>
        ) : (
          children
        )}
      </View>
    </AppModal>
  );
}
