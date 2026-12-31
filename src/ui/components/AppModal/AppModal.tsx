import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type ModalProps,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useThemedStyles } from '@ui/theme';

import { SelectOverlayHost } from '../SelectField/SelectOverlay';
import { AndroidKeyboardViewport } from './AndroidKeyboardViewport';
import { createStyles } from './styles';
import type { SheetExitVisual } from './sheetExitVisual';

const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 1200;

export function shouldDismissSheetSwipe(distanceY: number, velocityY: number): boolean {
  return distanceY > DISMISS_DISTANCE || (distanceY > 16 && velocityY > DISMISS_VELOCITY);
}

export function shouldStartSheetSwipe(distanceY: number, distanceX: number): boolean {
  return distanceY > 8 && distanceY > Math.abs(distanceX);
}

export type AppModalProps = React.PropsWithChildren<
  Readonly<{
    visible: boolean;
    presentation?: 'dialog' | 'sheet';
    compactDialog?: boolean;
    scrollable?: boolean;
    avoidAndroidKeyboard?: boolean;
    /** Public input sheets may consume Android Back by dismissing their keyboard first. */
    keyboardBackFirst?: boolean;
    onRequestClose: () => void;
    /** Android Back may return one logical sheet step instead of closing the window. */
    onRequestBack?: () => void;
    onDismiss?: ModalProps['onDismiss'];
    title?: string;
    description?: string;
    swipeToDismiss?: boolean;
    animationType?: ModalProps['animationType'];
    contentSized?: boolean;
    sheetPreset?: 'standard' | 'picker';
    sheetBackground?: 'surface' | 'background';
    closeLabel?: string;
    dragDismissLabel?: string;
    dismissHandlePanelLabel?: string;
    swipeHeader?: React.ReactNode;
    exitMotion?: SheetExitVisual;
    closeDisabled?: boolean;
  }>
>;

export function AppModal({
  visible,
  onRequestClose,
  onRequestBack,
  onDismiss,
  title,
  description,
  swipeToDismiss = false,
  swipeHeader,
  exitMotion,
  closeDisabled = false,
  children,
  presentation = 'dialog',
  compactDialog = false,
  scrollable = false,
  avoidAndroidKeyboard = false,
  keyboardBackFirst = false,
  animationType = 'fade',
  contentSized = false,
  sheetBackground = 'surface',
  sheetPreset = 'standard',
  closeLabel = 'Close dialog',
  dragDismissLabel = 'Drag down to close',
  dismissHandlePanelLabel,
}: AppModalProps) {
  const styles = useThemedStyles(createStyles);
  const closeSelect = useRef<(() => boolean) | undefined>(undefined);
  const offsetY = useRef(new Animated.Value(0)).current;
  const translation = exitMotion?.translation;
  const slideY = useMemo(
    () => translation ? Animated.add(offsetY, translation) : offsetY,
    [translation, offsetY],
  );
  const dragState = useRef<{ origin?: { x: number; y: number }; accepted: boolean }>({ accepted: false });
  const dismissDispatched = useRef(false);
  const isSheet = presentation === 'sheet';
  const draggable = visible && isSheet && swipeToDismiss && !closeDisabled && (exitMotion?.ready ?? true);
  const hasDismissHandle = presentation === 'sheet' && swipeToDismiss && dismissHandlePanelLabel !== undefined;
  const accessibleHandle = visible && hasDismissHandle;
  const hasDragRegion = visible && isSheet && swipeToDismiss;
  useEffect(() => {
    if (!visible || (!draggable && !exitMotion?.closing)) {
      dismissDispatched.current = false;
      dragState.current = { accepted: false };
      offsetY.stopAnimation();
      offsetY.setValue(0);
    }
  }, [visible, draggable, exitMotion?.closing, offsetY]);
  const requestDismiss = useMemo(() => {
    return () => {
      if (!visible || closeDisabled) return;
      if (exitMotion) { onRequestClose(); return; }
      if (!hasDismissHandle) { onRequestClose(); return; }
      if (dismissDispatched.current) return;
      dismissDispatched.current = true;
      onRequestClose();
    };
  }, [hasDismissHandle, onRequestClose, visible, closeDisabled, exitMotion]);
  const drag = useMemo(
    () =>
      Gesture.Pan()
        .enabled(draggable)
        .runOnJS(true)
        .maxPointers(1)
        .activeOffsetY(8)
        .failOffsetY(-8)
        .onBegin(event => {
          dragState.current = { origin: { x: event.absoluteX, y: event.absoluteY }, accepted: false };
        })
        .onStart(event => {
          // RNGH resets translation on activation. Compare window positions across BEGAN and ACTIVE
          // instead of letting a fixed horizontal fail offset reject a vertical-dominant diagonal pull.
          const origin = dragState.current.origin;
          const accepted =
            origin !== undefined && shouldStartSheetSwipe(event.absoluteY - origin.y, event.absoluteX - origin.x);
          dragState.current.accepted = accepted;
          if (accepted && origin) {
            offsetY.stopAnimation();
            offsetY.setValue(event.absoluteY - origin.y);
          }
        })
        .onUpdate(event => {
          const { origin, accepted } = dragState.current;
          if (accepted && origin) offsetY.setValue(Math.max(0, event.absoluteY - origin.y));
        })
        .onEnd((event, success) => {
          const { origin, accepted } = dragState.current;
          if (!accepted || !origin) return;
          const distanceY = event.absoluteY - origin.y;
          dragState.current = { accepted: false };
          const dismiss = success && shouldDismissSheetSwipe(distanceY, event.velocityY);
          // An animated exit continues from the current drag. Only rejected/short pulls rebound.
          if (!dismiss || !exitMotion?.willAnimateClose()) Animated.spring(offsetY, { toValue: 0, useNativeDriver: true }).start();
          if (dismiss) requestDismiss();
        })
        .onFinalize(() => {
          // Cancellation can finalize without a successful end. Never leave a
          // partially moved panel behind after a gesture or viewport retires.
          if (dragState.current.accepted) {
            Animated.spring(offsetY, { toValue: 0, useNativeDriver: true }).start();
          }
          dragState.current = { accepted: false };
        }),
    [draggable, offsetY, requestDismiss, exitMotion],
  );
  const tapHandle = useMemo(() => {
    if (!accessibleHandle) return undefined;
    // A pan owns a recognized drag even when it rebounds. Require it to fail
    // before accepting the existing hit area's tap, including horizontal motion.
    return Gesture.Tap()
      .runOnJS(true)
      .maxDistance(8)
      .requireExternalGestureToFail(drag)
      .onEnd((_event, success) => {
        if (success) requestDismiss();
      });
  }, [accessibleHandle, drag, requestDismiss]);
  // Android focusable View emits a native click with no pointerType for
  // keyboard/DPAD confirmation. Pointer clicks belong to the tap/pan above.
  const keyboardClick: Pick<React.ComponentProps<typeof View>, 'onClick'> | undefined = Platform.OS === 'android'
    ? {
        onClick: event => {
          if (event.target !== event.currentTarget || 'pointerType' in event.nativeEvent) return;
          requestDismiss();
        },
      }
    : undefined;
  const scrollableDialog = presentation === 'dialog' && scrollable;
  const androidKeyboard = Platform.OS === 'android' && (scrollableDialog || avoidAndroidKeyboard);
  // A picker is bottom-anchored and percentage-sized. Resize its containing
  // viewport rather than adding padding inside the already-positioned panel.
  const iosPickerKeyboard = Platform.OS === 'ios' && presentation === 'sheet' && sheetPreset === 'picker';
  const Overlay = androidKeyboard ? AndroidKeyboardViewport
    : scrollableDialog || iosPickerKeyboard ? KeyboardAvoidingView : View;
  const overlayProps = iosPickerKeyboard ? { behavior: 'height' as const }
    : !androidKeyboard && scrollableDialog ? { behavior: 'padding' as const } : {};
  const Container = presentation === 'sheet' ? SafeAreaView : View;
  const containerProps =
    presentation === 'sheet'
      ? { edges: contentSized ? (['right', 'bottom', 'left'] as const) : (['bottom'] as const) }
      : {};
  const content = (
    <>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {children}
    </>
  );
  const backdrop = (
    <Pressable
      accessibilityLabel={accessibleHandle ? undefined : closeLabel}
      accessibilityRole={accessibleHandle ? undefined : 'button'}
      accessible={accessibleHandle ? false : undefined}
      accessibilityElementsHidden={accessibleHandle ? true : undefined}
      importantForAccessibility={accessibleHandle ? 'no' : undefined}
      onPress={requestDismiss}
      style={exitMotion ? styles.backdropHit : styles.backdrop}
    />
  );
  const overlay = (
    <Overlay {...overlayProps} style={[styles.overlay, presentation === 'sheet' ? styles.sheetOverlay : compactDialog ? styles.compactDialogOverlay : undefined]}>
      {exitMotion ? (
        <Animated.View style={[styles.backdrop, { opacity: exitMotion.closing ? exitMotion.opacity : 1 }]}>{backdrop}</Animated.View>
      ) : backdrop}
      <Animated.View
        onStartShouldSetResponderCapture={exitMotion?.blocksInteraction}
        onClickCapture={exitMotion ? event => {
          // Android hardware Enter/DPAD and accessibility activation dispatch topClick.
          // Capture also guards the frame before the closing state reaches the native tree.
          if (exitMotion.blocksInteraction()) event.stopPropagation();
        } : undefined}
        // Keep the moving panel as the touch target without activating its children or the backdrop.
        pointerEvents={exitMotion && !exitMotion.ready ? 'box-only' : undefined}
        accessibilityElementsHidden={exitMotion && !exitMotion.ready ? true : undefined}
        importantForAccessibility={exitMotion && !exitMotion.ready ? 'no-hide-descendants' : undefined}
        onLayout={exitMotion?.measure}
        style={[
          styles.dialog,
          compactDialog && presentation === 'dialog' ? styles.compactDialog : undefined,
          presentation === 'sheet' ? styles.sheet : undefined,
          presentation === 'sheet' && sheetPreset === 'picker' ? styles.pickerSheet : undefined,
          presentation === 'sheet' && sheetBackground === 'background' ? styles.sheetBackground : undefined,
          presentation === 'sheet' && contentSized ? styles.contentSizedSheet : undefined,
          isSheet && exitMotion ? { opacity: exitMotion.opacity } : undefined,
          isSheet && (swipeToDismiss || exitMotion) ? { transform: [{ translateY: slideY }] } : undefined,
        ]}
      >
        <Container
          {...containerProps}
          accessibilityViewIsModal
          accessibilityLabel={accessibleHandle ? dismissHandlePanelLabel : undefined}
          accessible={accessibleHandle ? false : undefined}
          importantForAccessibility={accessibleHandle ? 'no' : undefined}
          onAccessibilityEscape={requestDismiss}
          style={[
            presentation === 'sheet'
              ? styles.sheetContent
              : scrollableDialog
                ? styles.dialogScroll
                : styles.dialogContent,
            presentation === 'sheet' && contentSized ? styles.contentSizedSheetContent : undefined,
          ]}
        >
          {hasDragRegion ? (
            <GestureDetector gesture={drag}>
              <View collapsable={false}>
                {tapHandle ? (
                  <GestureDetector gesture={tapHandle}>
                    <View
                      {...keyboardClick}
                      collapsable={false}
                      accessible
                      focusable
                      accessibilityRole="button"
                      accessibilityLabel={closeLabel}
                      accessibilityHint={dragDismissLabel}
                      accessibilityActions={Platform.OS === 'android' ? [{ name: 'activate', label: closeLabel }] : undefined}
                      onAccessibilityAction={event => {
                        if (event.nativeEvent.actionName === 'activate') requestDismiss();
                      }}
                      onAccessibilityTap={requestDismiss}
                      style={styles.dragTarget}
                    >
                      <View style={styles.dragHandle} />
                    </View>
                  </GestureDetector>
                ) : (
                  <View accessibilityLabel={dragDismissLabel} style={styles.dragTarget}>
                    <View style={styles.dragHandle} />
                  </View>
                )}
                {swipeHeader}
              </View>
            </GestureDetector>
          ) : presentation === 'sheet' ? (
            swipeHeader
          ) : null}
          {scrollableDialog ? (
            <ScrollView
              style={styles.dialogScroll}
              contentContainerStyle={styles.dialogScrollContent}
              keyboardShouldPersistTaps="handled"
            >
              {content}
            </ScrollView>
          ) : (
            content
          )}
        </Container>
      </Animated.View>
    </Overlay>
  );
  const hosted = (
    <SelectOverlayHost modal enabled={visible && (exitMotion?.ready ?? true)} backRef={closeSelect}>
      {overlay}
    </SelectOverlayHost>
  );
  return (
    <Modal
      animationType={exitMotion ? 'none' : animationType}
      onShow={exitMotion?.onShow}
      onRequestClose={() => {
        // RN Modal forwards Android Back directly to JS. The Dialog's IME
        // need not publish metrics through the underlying Activity root, so
        // focused input is the conservative fallback for ordinary editors.
        // Never defer a security/authorization cancellation for the IME.
        if (Platform.OS === 'android' && keyboardBackFirst &&
            (Keyboard.isVisible() || TextInput.State.currentlyFocusedInput?.())) {
          Keyboard.dismiss();
          return;
        }
        if (closeSelect.current?.()) return;
        if (onRequestBack) {
          if (visible && !closeDisabled) onRequestBack();
        } else requestDismiss();
      }}
      onDismiss={onDismiss}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      {presentation === 'sheet' && swipeToDismiss ? (
        <GestureHandlerRootView>{hosted}</GestureHandlerRootView>
      ) : (
        hosted
      )}
    </Modal>
  );
}
