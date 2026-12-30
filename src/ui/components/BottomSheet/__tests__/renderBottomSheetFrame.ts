import React from 'react';
import { Animated } from 'react-native';
import type { AppModal } from '../../AppModal';
import { BottomSheet, type BottomSheetProps } from '../BottomSheet';
import { SheetPresentationMotion } from '../SheetPresentationMotion';
import type { SheetPresentation } from '../SheetPresentationMotion';

export function renderBottomSheetFrame(props: BottomSheetProps) {
  const owner = BottomSheet(props) as React.ReactElement<React.ComponentProps<typeof SheetPresentationMotion>>;
  if (owner.type !== SheetPresentationMotion) throw new Error('Business sheet must have the shared motion owner');
  const progress = new Animated.Value(0);
  const motion: SheetPresentation = {
    closing: false, ready: true,
    dismiss: props.closeDisabled ? () => {} : props.onClose,
    opacity: Animated.subtract(1, progress),
    translation: Animated.multiply(progress, new Animated.Value(0)),
    blocksInteraction: () => false,
    willAnimateClose: () => props.animateUserClose === true,
    onShow: () => {},
    measure: () => {},
  };
  return owner.props.children(motion) as React.ReactElement<React.ComponentProps<typeof AppModal>>;
}
