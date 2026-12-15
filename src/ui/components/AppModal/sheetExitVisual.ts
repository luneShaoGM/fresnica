import type { Animated, LayoutChangeEvent } from 'react-native';

export type SheetExitVisual = Readonly<{
  closing: boolean;
  blocksInteraction: () => boolean;
  translation: Animated.AnimatedMultiplication;
  opacity: Animated.AnimatedSubtraction;
  measure: (event: LayoutChangeEvent) => void;
}>;
