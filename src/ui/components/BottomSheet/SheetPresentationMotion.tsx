import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing } from 'react-native';

import type { SheetExitVisual } from '../AppModal/sheetExitVisual';

export type SheetPresentation = SheetExitVisual & Readonly<{ dismiss: () => void }>;
type Phase = 'hidden' | 'preparing' | 'opening' | 'open' | 'closing' | 'closed' | 'suspended';

export function SheetPresentationMotion({ visible, disabled, animateClose, presentationKey, onClose, children }: Readonly<{
  visible: boolean;
  disabled: boolean;
  animateClose: boolean;
  presentationKey?: string | number;
  onClose: () => void;
  children: (motion: SheetPresentation) => React.ReactElement;
}>) {
  const [phase, setPhase] = useState<Phase>('hidden');
  const current = useRef<Phase>('hidden');
  const [progress] = useState(() => new Animated.Value(1));
  const [height] = useState(() => new Animated.Value(0));
  const translation = useMemo(() => Animated.multiply(progress, height), [progress, height]);
  const opacity = useMemo(() => Animated.subtract(1, progress), [progress]);
  const measured = useRef(false);
  const shown = useRef(false);
  const reduced = useRef(true);
  const foreground = useRef(AppState.currentState !== 'background');
  const alive = useRef(false);
  const cycle = useRef<{ visible: boolean; key?: string | number } | undefined>(undefined);
  const visibleRef = useRef(visible);
  const disabledRef = useRef(disabled);
  const animateCloseRef = useRef(animateClose);
  const immediateDispatched = useRef(false);
  const pending = useRef<Animated.CompositeAnimation | null>(null);
  const close = useRef(onClose);
  const change = useCallback((next: Phase) => { current.current = next; setPhase(next); }, []);
  const stop = useCallback(() => {
    const animation = pending.current;
    pending.current = null; // Invalidates the completion before native stop.
    animation?.stop();
  }, []);
  const settleOpen = useCallback(() => {
    progress.setValue(0);
    change('open');
  }, [change, progress]);
  const openWhenReady = useCallback((animate = true) => {
    if (!alive.current || !visibleRef.current || !foreground.current || !shown.current || !measured.current ||
        (current.current !== 'preparing' && current.current !== 'suspended')) return;
    if (reduced.current || !animate) { settleOpen(); return; }
    change('opening');
    const animation = Animated.timing(progress, {
      toValue: 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true,
    });
    pending.current = animation;
    animation.start(({ finished }) => {
      if (pending.current !== animation || !alive.current) return;
      pending.current = null;
      if (finished) settleOpen();
      else if (current.current === 'opening') settleOpen();
    });
  }, [change, progress, settleOpen]);
  // A logical owner can replace a review with its authentication step inside
  // the same visible sheet. Only animate/delay a presentation-only dismissal.
  useLayoutEffect(() => {
    close.current = onClose;
    visibleRef.current = visible;
    disabledRef.current = disabled;
    animateCloseRef.current = animateClose;
    immediateDispatched.current = false;
    if (disabled && current.current === 'closing') {
      stop();
      settleOpen();
    }
  }, [onClose, visible, disabled, animateClose, children, settleOpen, stop]);

  useLayoutEffect(() => {
    alive.current = true;
    const previous = cycle.current;
    cycle.current = { visible, key: presentationKey };
    immediateDispatched.current = false;
    if (!previous || previous.visible !== visible) {
      measured.current = false;
      shown.current = false;
      reduced.current = true;
      foreground.current = AppState.currentState !== 'background';
      progress.setValue(1);
      change(visible ? 'preparing' : 'hidden');
    } else if (visible && previous.key !== presentationKey) {
      // The host is already on screen. Replacing its content retires the old
      // generation without waiting for a native onShow that cannot fire again.
      if (shown.current && measured.current && foreground.current) settleOpen();
      else { progress.setValue(1); change('preparing'); openWhenReady(false); }
    } else if (visible && (current.current === 'opening' || current.current === 'closing')) {
      // React effect replay / Fast Refresh does not recreate a native window.
      // Drop the old animation completion and retain the ready presentation.
      settleOpen();
    }
    return () => { alive.current = false; stop(); };
  }, [visible, progress, presentationKey, change, openWhenReady, settleOpen, stop]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      changed = true;
      reduced.current = value;
      if (!value || !alive.current) return;
      if (current.current === 'opening') { stop(); settleOpen(); }
      else if (current.current === 'closing') {
        stop();
        change('closed');
        close.current();
      }
    });
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && !changed) reduced.current = value;
    }, () => { /* Unknown preference uses immediate motion-free presentation. */ });
    const lifecycle = AppState.addEventListener('change', state => {
      if (state === 'background') {
        foreground.current = false;
        if (!alive.current || !visibleRef.current || current.current === 'closed') return;
        // A late exit completion cannot act on an account or review retired by
        // the feature/lock owner. Inactive OS dialogs are not background.
        stop();
        immediateDispatched.current = false;
        progress.setValue(1);
        change('suspended');
      } else if (state === 'active') {
        foreground.current = true;
        openWhenReady(false);
      }
    });
    return () => { active = false; subscription.remove(); lifecycle.remove(); };
  }, [visible, change, openWhenReady, progress, settleOpen, stop]);

  const dismiss = useCallback(() => {
    if (!alive.current || !visibleRef.current || !foreground.current || disabledRef.current ||
        current.current === 'closing' || current.current === 'closed' || immediateDispatched.current) return;
    immediateDispatched.current = true;
    if (!animateCloseRef.current) {
      close.current(); // Cancel/reject/retire a sensitive or multistep owner immediately.
      return;
    }
    if (reduced.current || current.current !== 'open') {
      stop();
      progress.setValue(1);
      change('closed');
      close.current();
      return;
    }
    change('closing');
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true,
    });
    pending.current = animation;
    animation.start(({ finished }) => {
      if (pending.current !== animation || !alive.current) return;
      pending.current = null;
      if (finished) { change('closed'); close.current(); }
      else { immediateDispatched.current = false; settleOpen(); }
    });
  }, [change, progress, settleOpen, stop]);
  return children({
    closing: phase === 'closing' || phase === 'closed',
    ready: phase === 'open',
    dismiss,
    opacity,
    translation,
    willAnimateClose: () => animateCloseRef.current && !reduced.current && current.current === 'open',
    blocksInteraction: () => current.current !== 'open' || immediateDispatched.current,
    onShow: () => { shown.current = true; openWhenReady(); },
    measure: ({ nativeEvent: { layout } }) => {
      if (layout.height <= 0 || current.current === 'closing' || current.current === 'closed') return;
      measured.current = true;
      height.setValue(layout.height);
      openWhenReady();
    },
  });
}
