import React from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';

import { AppIcon, type AppIconName } from '../AppIcon';
import { AppModal } from '../AppModal';
import { BottomSheetTitleDivider } from './BottomSheetTitleDivider';
import { createStyles } from './styles';
import { SheetExitMotion, type SheetExitPresentation } from './SheetExitMotion';

type BottomSheetHeaderAction = Readonly<{
  id?: string;
  icon: AppIconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  selected?: boolean;
  color?: string;
}>;

type BottomSheetHeaderProps = Readonly<{
  title: string;
  closeLabel: string;
  onClose: () => void;
  closeDisabled?: boolean;
  headerActions?: readonly BottomSheetHeaderAction[];
}>;

/** Shared chrome for both app sheets and native stack form sheets. */
export function BottomSheetHeader(props: BottomSheetHeaderProps): React.JSX.Element {
  return renderBottomSheetHeader(props, useThemedStyles(createStyles));
}

function renderBottomSheetHeader(
  { title, closeLabel, onClose, closeDisabled, headerActions = [] }: BottomSheetHeaderProps,
  styles: ReturnType<typeof createStyles>,
): React.JSX.Element {
  return (
    <View style={styles.pickerHeader}>
      <Text accessibilityRole="header" style={styles.pickerTitle}>{title}</Text>
      <View style={styles.headerActions}>
        {[
          ...headerActions,
          { icon: 'close' as const, label: closeLabel, onPress: onClose, disabled: closeDisabled },
        ].map(action => (
          <Pressable
            key={action.id ?? action.label}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityState={{ disabled: Boolean(action.disabled || action.busy), busy: Boolean(action.busy), selected: action.selected }}
            disabled={action.disabled || action.busy}
            onPress={action.onPress}
            style={({ pressed }) => [styles.pickerClose, pressed && styles.pickerPressed]}
          >
            {action.busy ? <ActivityIndicator size="small" /> : <AppIcon name={action.icon} size={20} color={action.color} />}
          </Pressable>
        ))}
      </View>
      <BottomSheetTitleDivider style={styles.headerDivider} />
    </View>
  );
}

export type BottomSheetProps = React.PropsWithChildren<
  Readonly<{
    visible: boolean;
    onClose: () => void;
    onDismiss?: () => void;
    title?: string;
    closeDisabled?: boolean;
    /** Only for presentation-only sheets. */
    animateUserClose?: boolean;
    headerActions?: readonly BottomSheetHeaderAction[];
    closeLabel?: string;
    avoidAndroidKeyboard?: boolean;
    variant?: 'standard' | 'picker' | 'content';
    swipeHeader?: React.ReactNode;
    pickerFooterLabel?: string;
    pickerChrome?: Readonly<{ title: string; cancelLabel: string }>;
  }>
>;

export function BottomSheet({
  visible,
  onClose,
  onDismiss,
  title,
  closeDisabled = false,
  animateUserClose = false,
  headerActions = [],
  closeLabel,
  avoidAndroidKeyboard = false,
  variant = 'standard',
  swipeHeader,
  pickerFooterLabel,
  pickerChrome,
  children,
}: BottomSheetProps): React.JSX.Element {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  const dismissLabel = closeLabel ?? t('common.close');
  const render = (motion?: SheetExitPresentation) => {
    const dismiss = motion?.dismiss ?? onClose;
    const header = title
      ? renderBottomSheetHeader({ title, closeLabel: dismissLabel, onClose: dismiss, closeDisabled, headerActions }, styles)
      : undefined;

    return (
      <AppModal
        animationType="slide"
        avoidAndroidKeyboard={avoidAndroidKeyboard}
        closeLabel={dismissLabel}
        contentSized={variant === 'content'}
        dragDismissLabel={t('common.dragDownToClose')}
        onRequestClose={dismiss}
        exitMotion={motion}
        onDismiss={onDismiss}
        presentation="sheet"
        sheetBackground={variant === 'standard' ? 'background' : 'surface'}
        sheetPreset={variant === 'content' ? 'standard' : variant}
        swipeHeader={header ?? swipeHeader}
        swipeToDismiss
        visible={visible}
      >
        <View style={variant === 'picker' ? styles.pickerPanel : variant === 'content' ? styles.contentPanel : styles.panel}>
          {variant === 'picker' && (pickerChrome || pickerFooterLabel) ? (
            <View style={styles.pickerLayout}>
              {pickerChrome && !title ? (
                <View style={styles.pickerHeader}>
                  <Text accessibilityRole="header" style={styles.pickerTitle}>
                    {pickerChrome.title}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={dismissLabel}
                    onPress={dismiss}
                    style={({ pressed }) => [styles.pickerClose, pressed && styles.pickerPressed]}
                  >
                    <AppIcon name="close" />
                  </Pressable>
                  <BottomSheetTitleDivider style={styles.headerDivider} />
                </View>
              ) : null}
              {children}
              <View style={styles.pickerFooter}>
                <Pressable
                  accessibilityRole="button"
                  onPress={dismiss}
                  style={({ pressed }) => [styles.pickerCancel, pressed && styles.pickerPressed]}
                >
                  <Text style={styles.pickerCancelText}>{pickerFooterLabel ?? pickerChrome?.cancelLabel}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            children
          )}
        </View>
      </AppModal>
    );
  };
  return animateUserClose && Platform.OS === 'android'
    ? <SheetExitMotion visible={visible} disabled={closeDisabled} onClose={onClose}>{render}</SheetExitMotion>
    : render();
}
