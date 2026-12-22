import React, { useContext } from 'react';
import { IconButton, type IconButtonProps } from '@fresnica/ui-native';
import { FeedbackContext } from '@ui/feedback';
import { Pressable } from 'react-native';
import { styles } from './NativeIconButton.styles';
import { useAppTheme } from '@ui/theme';

type Props = IconButtonProps & { outlineCircle?: boolean; selected?: boolean };

export function NativeIconButton({ onPress, outlineCircle, selected, ...props }: Props) {
  const feedback = useContext(FeedbackContext);
  const handlePress = onPress ? () => { feedback?.(); onPress(); } : undefined;
  if (outlineCircle) return <OutlinedIconButton {...props} selected={selected} onPress={handlePress} />;
  return <IconButton {...props} onPress={handlePress} />;
}

function OutlinedIconButton({ label, icon, disabled = false, onPress, nativeID, testID, selected }: IconButtonProps & { selected?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      nativeID={nativeID}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [
        styles.outlineCircle,
        {
          borderColor: selected ? colors.actionPrimary : colors.border,
          backgroundColor: selected || pressed ? colors.actionPrimarySubtle : 'transparent',
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      {icon}
    </Pressable>
  );
}
