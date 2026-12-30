import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';

import { AppIcon, type AppIconName } from '../AppIcon';
import { AppModal } from '../AppModal';
import { BottomSheetTitleDivider } from './BottomSheetTitleDivider';
import { createStyles } from './styles';
import { SheetPresentationMotion, type SheetPresentation } from './SheetPresentationMotion';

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

type SheetBackAction = Readonly<{ label: string; onPress: () => void; disabled?: boolean }>;

type BottomSheetHeaderProps = Readonly<{
  title: string;
  closeLabel: string;
  onClose: () => void;
  closeDisabled?: boolean;
  headerActions?: readonly BottomSheetHeaderAction[];
  backAction?: SheetBackAction;
  titleRef?: React.Ref<React.ElementRef<typeof Text>>;
  /** A sensitive inner step can retire via its existing Back action only. */
  dismissAsBack?: boolean;
}>;

/** Shared chrome for both app sheets and native stack form sheets. */
export function BottomSheetHeader(props: BottomSheetHeaderProps): React.JSX.Element {
  return renderBottomSheetHeader(props, useThemedStyles(createStyles));
}

function renderBottomSheetHeader(
  { title, closeLabel, onClose, closeDisabled, headerActions = [], backAction, titleRef, dismissAsBack = false }: BottomSheetHeaderProps,
  styles: ReturnType<typeof createStyles>,
): React.JSX.Element {
  const leading = dismissAsBack ? { label: closeLabel, onPress: onClose, disabled: closeDisabled } : backAction;
  return (
    <View style={styles.pickerHeader}>
      {leading ? (
        <Pressable accessibilityRole="button" accessibilityLabel={leading.label}
          accessibilityState={{ disabled: Boolean(leading.disabled || closeDisabled) }}
          disabled={leading.disabled || closeDisabled} onPress={leading.onPress}
          style={({ pressed }) => [styles.pickerClose, pressed && styles.pickerPressed]}>
          <AppIcon name="arrowLeft" size={20} />
        </Pressable>
      ) : null}
      <Text ref={titleRef} accessibilityRole="header" style={styles.pickerTitle}>{title}</Text>
      <View style={styles.headerActions}>
        {[
          ...headerActions,
          ...(!dismissAsBack ? [{ icon: 'close' as const, label: closeLabel, onPress: onClose, disabled: closeDisabled }] : []),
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
    presentationKey?: string | number;
    headerActions?: readonly BottomSheetHeaderAction[];
    /** An internal step has a left Back action, distinct from full-sheet dismissal. */
    backAction?: SheetBackAction;
    titleRef?: React.Ref<React.ElementRef<typeof Text>>;
    dismissAsBack?: boolean;
    closeLabel?: string;
    avoidAndroidKeyboard?: boolean;
    keyboardBackFirst?: boolean;
    /** Render a body that needs the same presentation-only dismiss action as the header. */
    renderBody?: (dismiss: () => void) => React.ReactNode;
    variant?: 'standard' | 'picker' | 'content';
    swipeHeader?: React.ReactNode;
    /** An explicit completion action, not a second Cancel/Close. */
    pickerFooterLabel?: string;
    dragDismissLabel?: string;
    dismissHandlePanelLabel?: string;
  }>
>;

export function BottomSheet({
  visible,
  onClose,
  onDismiss,
  title,
  closeDisabled = false,
  animateUserClose = false,
  presentationKey,
  headerActions = [],
  backAction,
  titleRef,
  dismissAsBack = false,
  closeLabel,
  avoidAndroidKeyboard = false,
  keyboardBackFirst = animateUserClose && avoidAndroidKeyboard,
  renderBody,
  variant = 'standard',
  swipeHeader,
  pickerFooterLabel,
  dragDismissLabel,
  dismissHandlePanelLabel,
  children,
}: BottomSheetProps): React.JSX.Element {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  const dismissLabel = closeLabel ?? t('common.close');
  const render = (motion: SheetPresentation) => {
    const dismiss = motion.dismiss;
    const body = renderBody ? renderBody(dismiss) : children;
    const stepBack = backAction && !dismissAsBack ? {
      ...backAction,
      onPress: () => {
        if (visible && !closeDisabled && !backAction.disabled && !motion.blocksInteraction()) backAction.onPress();
      },
    } : undefined;
    const header = title
      ? renderBottomSheetHeader({ title, closeLabel: dismissLabel, onClose: dismiss, closeDisabled, headerActions,
          backAction: stepBack, titleRef, dismissAsBack }, styles)
      : undefined;

    return (
      <AppModal
        animationType="none"
        avoidAndroidKeyboard={avoidAndroidKeyboard}
        keyboardBackFirst={keyboardBackFirst}
        closeLabel={dismissLabel}
        contentSized={variant === 'content'}
        dragDismissLabel={dragDismissLabel ?? t('common.dragDownToClose')}
        dismissHandlePanelLabel={dismissHandlePanelLabel}
        closeDisabled={closeDisabled}
        onRequestClose={dismiss}
        onRequestBack={stepBack?.onPress}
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
          {variant === 'picker' && pickerFooterLabel ? (
            <View style={styles.pickerLayout}>
              {body}
              <View style={styles.pickerFooter}>
                <Pressable
                  accessibilityRole="button"
                  disabled={closeDisabled}
                  onPress={dismiss}
                  style={({ pressed }) => [styles.pickerCancel, pressed && styles.pickerPressed]}
                >
                  <Text style={styles.pickerCancelText}>{pickerFooterLabel}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            body
          )}
        </View>
      </AppModal>
    );
  };
  // One motion owner for every business sheet. Security/lifetime-sensitive
  // callers deliberately keep immediate close; opening and chrome are shared.
  return <SheetPresentationMotion visible={visible} disabled={closeDisabled}
    animateClose={animateUserClose} presentationKey={presentationKey} onClose={onClose}>{render}</SheetPresentationMotion>;
}
