import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

import type { SheetExitVisual } from '../AppModal/sheetExitVisual';

export type SheetExitPresentation = SheetExitVisual & Readonly<{ dismiss: () => void }>;

export function SheetExitMotion({ visible, disabled, onClose, children }: Readonly<{
  visible: boolean;
  disabled: boolean;
  onClose: () => void;
  children: (motion: SheetExitPresentation) => React.ReactElement;
}>) {
  const [closing, setClosing] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const [height] = useState(() => new Animated.Value(0));
  const translation = useMemo(() => Animated.multiply(progress, height), [progress, height]);
  const opacity = useMemo(() => Animated.subtract(1, progress), [progress]);
  const measured = useRef(false);
  const reduced = useRef(true);
  const active = useRef(false);
  const pending = useRef<Animated.CompositeAnimation | null>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);

  useLayoutEffect(() => {
    active.current = visible && !disabled;
    if (!visible) measured.current = false;
    progress.setValue(0);
    setClosing(false);
    return () => {
      active.current = false;
      const animation = pending.current;
      pending.current = null;
      animation?.stop();
    };
  }, [disabled, progress, visible]);

  useEffect(() => {
    if (!visible) return;
    let current = true;
    let changed = false;
    reduced.current = true; // No motion until the accessibility preference is known.
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      changed = true;
      reduced.current = value;
      const animation = pending.current;
      if (value && animation) {
        pending.current = null;
        animation.stop();
        close.current();
      }
    });
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (current && !changed) reduced.current = value;
    }, () => { /* Keep the no-motion fallback if the native preference is unavailable. */ });
    return () => { current = false; subscription.remove(); };
  }, [visible]);

  const dismiss = () => {
    if (!active.current) return;
    active.current = false; // Back, drag, header or a repeated tap can win only once.
    if (reduced.current || !measured.current) {
      close.current();
      return;
    }
    setClosing(true);
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true,
    });
    pending.current = animation;
    animation.start(({ finished }) => {
      if (pending.current !== animation) return;
      pending.current = null;
      if (finished) close.current();
      else {
        active.current = true;
        progress.setValue(0);
        setClosing(false);
      }
    });
  };
  return children({
    closing, dismiss, opacity, translation,
    blocksInteraction: () => !active.current && visible && !disabled,
    measure: ({ nativeEvent: { layout } }) => {
      if (layout.height <= 0) return;
      measured.current = true;
      height.setValue(layout.height);
    },
  });
}
