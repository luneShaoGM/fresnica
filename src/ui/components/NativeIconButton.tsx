import React, { useContext } from 'react';
import { IconButton, type IconButtonProps } from '@fresnica/ui-native';
import { FeedbackContext } from '@ui/feedback';

export function NativeIconButton({ onPress, ...props }: IconButtonProps) {
  const feedback = useContext(FeedbackContext);
  return (
    <IconButton
      {...props}
      onPress={
        onPress
          ? () => {
              feedback?.();
              onPress();
            }
          : undefined
      }
    />
  );
}
