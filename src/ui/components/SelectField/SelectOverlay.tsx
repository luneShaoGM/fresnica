import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../../locale';
import { selectOverlayPlacement, type Frame } from './selectOverlayPlacement';
import { createStyles, overlayFrame } from './styles';

export function createSelectRouteSignal() {
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    dismiss: () => { for (const listener of listeners) listener(); },
  };
}
export const SelectRouteSignal = createContext<ReturnType<typeof createSelectRouteSignal> | undefined>(undefined);
type Popup = Readonly<{
  anchor: React.RefObject<React.ComponentRef<typeof View> | null>;
  preferredOption: React.RefObject<React.ComponentRef<typeof View> | null>;
  compact: boolean;
  desiredHeight: number;
  dismiss: () => void;
  children: React.ReactNode;
}>;
type Entry = Popup & { id: object };
type Host = { present(entry: Entry): void; remove(id: object): void };
const HostContext = createContext<Host | undefined>(undefined);
const zeroInsets = { top: 0, right: 0, bottom: 0, left: 0 };

// Publish only the menu; the trigger remains a normal child of its card/scroll view.
export function SelectPopup(props: Popup) {
  const host = useContext(HostContext);
  const id = useRef({}).current;
  useLayoutEffect(() => {
    if (host) host.present({ ...props, id });
    else props.dismiss(); // Never fall back to selecting outside the current presentation.
  });
  useLayoutEffect(() => () => host?.remove(id), [host, id]);
  return null;
}

export function SelectOverlayHost({ children, modal = false, enabled = true, backRef }: React.PropsWithChildren<{
  modal?: boolean; enabled?: boolean; backRef?: React.RefObject<(() => boolean) | undefined>;
}>) {
  const [entry, setEntry] = useState<Entry>();
  const active = useRef<Entry | undefined>(undefined);
  const live = useRef(enabled);
  live.current = enabled;
  const host = useMemo<Host>(() => ({
    present(next) {
      if (!live.current) { next.dismiss(); return; }
      if (active.current && active.current.id !== next.id) active.current.dismiss();
      active.current = next;
      setEntry(next);
    },
    remove(id) {
      if (active.current?.id !== id) return;
      active.current = undefined;
      setEntry(undefined);
    },
  }), []);
  const dismiss = useCallback(() => {
    const current = active.current;
    if (!current) return false;
    host.remove(current.id);
    current.dismiss();
    return true;
  }, [host]);
  useLayoutEffect(() => {
    if (backRef) backRef.current = dismiss;
    return () => { if (backRef) backRef.current = undefined; };
  }, [backRef, dismiss]);
  useLayoutEffect(() => { if (!enabled) dismiss(); }, [enabled, dismiss]);
  const routeSignal = useContext(SelectRouteSignal);
  const owner = entry?.id;
  useLayoutEffect(() => {
    if (!owner) return;
    if (AppState.currentState != null && AppState.currentState !== 'active') { dismiss(); return; }
    const unsubscribe = routeSignal?.subscribe(dismiss);
    const app = AppState.addEventListener('change', state => { if (state !== 'active') dismiss(); });
    const back = modal ? undefined : BackHandler.addEventListener('hardwareBackPress', dismiss);
    return () => { unsubscribe?.(); app.remove(); back?.remove(); };
  }, [owner, dismiss, modal, routeSignal]);
  const visible = !!entry && enabled;
  return (
    <HostContext.Provider value={host}>
      <View style={overlayFrame.fill}>
        <View style={overlayFrame.fill} pointerEvents={visible ? 'none' : 'auto'}
          accessibilityElementsHidden={visible} importantForAccessibility={visible ? 'no-hide-descendants' : 'auto'}>
          {children}
        </View>
        {visible && <FloatingOptions entry={entry} modal={modal} dismiss={dismiss} />}
      </View>
    </HostContext.Provider>
  );
}

function FloatingOptions({ entry, modal, dismiss }: { entry: Entry; modal: boolean; dismiss: () => boolean }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useLocalization();
  const insets = useContext(SafeAreaInsetsContext);
  const surface = useRef<React.ComponentRef<typeof View>>(null);
  const measureEpoch = useRef({ id: 0 }).current;
  const [placement, place] = useState<ReturnType<typeof selectOverlayPlacement>>();
  const { anchor, compact, desiredHeight } = entry;
  const measure = useCallback(() => {
    const epoch = ++measureEpoch.id;
    const viewport = surface.current;
    const trigger = anchor.current;
    if (!trigger || !viewport) return;
    viewport.measureInWindow((x, y, width, height) => {
      if (epoch !== measureEpoch.id) return;
      const host: Frame = { x, y, width, height };
      trigger.measureInWindow((tx, ty, tw, th) => {
        if (epoch !== measureEpoch.id || anchor.current !== trigger) return;
        const keyboard = Keyboard.metrics();
        const next = selectOverlayPlacement(host, { x: tx, y: ty, width: tw, height: th },
          keyboard && keyboard.height > 0 ? keyboard.screenY : undefined, modal && insets ? insets : zeroInsets,
          compact, desiredHeight);
        if (!next) { dismiss(); return; }
        place(next);
      });
    });
  }, [anchor, compact, desiredHeight, dismiss, insets, measureEpoch, modal]);
  useLayoutEffect(() => {
    measure();
    return () => { ++measureEpoch.id; };
  }, [measure, measureEpoch]);
  useEffect(() => {
    // Detached native views can fail to call measureInWindow at all.
    if (placement) return;
    const timer = setTimeout(dismiss, 650);
    return () => clearTimeout(timer);
  }, [placement, dismiss]);
  useEffect(() => {
    const keyboard = (['keyboardDidChangeFrame', 'keyboardDidShow', 'keyboardDidHide'] as const)
      .map(event => Keyboard.addListener(event, measure));
    return () => keyboard.forEach(sub => sub.remove());
  }, [measure]);
  const dismissButton = useRef<React.ComponentRef<typeof View>>(null);
  const focused = useRef(false);
  const focusMenu = () => {
    if (focused.current || !dismissButton.current) return;
    focused.current = true;
    AccessibilityInfo.sendAccessibilityEvent(entry.preferredOption.current ?? dismissButton.current, 'focus');
  };
  const close = () => {
    if (dismiss()) requestAnimationFrame(() => {
      if (anchor.current && (AppState.currentState == null || AppState.currentState === 'active'))
        AccessibilityInfo.sendAccessibilityEvent(anchor.current, 'focus');
    });
  };
  return (
    <View ref={surface} style={StyleSheet.absoluteFill} collapsable={false}
      accessibilityViewIsModal onAccessibilityEscape={close} onLayout={measure}>
      <Pressable ref={dismissButton} style={StyleSheet.absoluteFill} accessibilityRole="button"
        accessibilityLabel={t('common.close')} onPress={close} />
      {placement && <View style={[styles.menuSurface, placement]} onLayout={focusMenu}>
        <ScrollView style={styles.menuScroll} contentContainerStyle={styles.options}
          keyboardShouldPersistTaps="handled" bounces={false}>
          {entry.children}
        </ScrollView>
      </View>}
    </View>
  );
}
