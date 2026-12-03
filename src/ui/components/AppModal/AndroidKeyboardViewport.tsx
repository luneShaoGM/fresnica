import React, { useSyncExternalStore } from 'react';
import { Keyboard, View, type ViewProps } from 'react-native';

function subscribe(notify: () => void) {
  const show = Keyboard.addListener('keyboardDidShow', notify);
  const hide = Keyboard.addListener('keyboardDidHide', notify);
  return () => {
    show.remove();
    hide.remove();
  };
}

// AppModal owns a full-screen, status-bar-translucent native window. Cap its flex
// viewport at the IME top; adjustResize can already have shortened that window.
// Never subtract the keyboard height from a frame that we resized ourselves.
function keyboardTop() {
  const metrics = Keyboard.metrics();
  return metrics && metrics.height > 0 && Number.isFinite(metrics.screenY) && metrics.screenY >= 0
    ? metrics.screenY
    : undefined;
}

export function AndroidKeyboardViewport({ style, children }: ViewProps) {
  const top = useSyncExternalStore(subscribe, keyboardTop);
  return <View style={[style, top === undefined ? undefined : { maxHeight: top }]}>{children}</View>;
}
