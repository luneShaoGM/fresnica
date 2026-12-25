import React, { useContext } from 'react';
import { Button, useUiTheme, type ButtonProps } from '@fresnica/ui-native';

import { FeedbackContext } from '@ui/feedback';
import { contrastText } from '@ui/theme/appearanceTheme';

type NativeButtonProps = Omit<ButtonProps, 'variant'> & {
  appearance?: 'interface-flow';
  variant?: ButtonProps['variant'] | 'danger-outline' | 'quiet-inline';
};

// Keep external package APIs behind the Fresnica presentation facade.
export function NativeButton({ appearance, variant, ...props }: NativeButtonProps) {
  const feedback = useContext(FeedbackContext);
  const theme = useUiTheme(props.theme);
  // Standalone transparent text actions share the confirmation button's outline.
  // Only unfilled controls need the app's readable content color on app surfaces.
  const destructive = variant === 'danger' || variant === 'danger-outline';
  const appearanceTheme = appearance === 'interface-flow' || destructive
    ? {
        ...theme,
        radii: { ...theme.radii, base: 12 },
        typography: { ...theme.typography, action: 14 },
        spacing: { ...theme.spacing, sm: 11, lg: 14 },
      }
    : props.theme;
  let buttonTheme = appearanceTheme;
  if (variant === 'danger') {
    // The UI package defaults to the primary button's text on a danger fill.
    buttonTheme = {
      ...theme,
      ...appearanceTheme,
      colors: { ...theme.colors, onPrimary: contrastText(theme.colors.negative) },
    };
  } else if (variant === 'quiet' || variant === 'quiet-inline' || variant === 'secondary' || variant === 'danger-outline') {
    buttonTheme = {
      ...theme,
      ...appearanceTheme,
      colors: { ...theme.colors, primary: variant === 'danger-outline' ? theme.colors.negative : theme.colors.contentPrimary },
    };
  }
  return (
    <Button
      {...props}
      theme={buttonTheme}
      variant={variant === 'danger-outline' || variant === 'quiet' ? 'secondary' : variant === 'quiet-inline' ? 'quiet' : variant}
      onPress={
        feedback && props.onPress
          ? (...args) => {
              feedback();
              return props.onPress?.(...args);
            }
          : props.onPress
      }
    />
  );
}
