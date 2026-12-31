import type { Animated, LayoutChangeEvent } from 'react-native';

export type SheetExitVisual = Readonly<{
  closing: boolean;
  ready: boolean;
  onShow: () => void;
  willAnimateClose: () => boolean;
  blocksInteraction: () => boolean;
  translation: Animated.AnimatedMultiplication;
  opacity: Animated.AnimatedSubtraction;
  measure: (event: LayoutChangeEvent) => void;
}>;
