import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { AppIcon } from '../../AppIcon';
import { HeaderActionButton, headerRefreshAction } from '../CenteredPageHeader';

jest.mock('@ui/theme', () => ({
  ...jest.requireActual('@ui/theme'),
  useThemedStyles: (create: (theme: unknown) => unknown) => create(jest.requireActual('@ui/theme').defaultTheme),
}));

it('uses the Swap refresh glyph at rest and the same disabled spinner while refreshing', () => {
  const onPress = jest.fn();
  const action = headerRefreshAction({ label: 'Refresh history', onPress });
  const idle = HeaderActionButton({ action });
  expect(idle.type).toBe(Pressable);
  expect(StyleSheet.flatten(idle.props.style({ pressed: false }))).toMatchObject({ backgroundColor: 'transparent', minWidth: 44, minHeight: 44 });
  expect(StyleSheet.flatten(idle.props.style({ pressed: true })).backgroundColor).toBe('transparent');
  expect(idle.props).toMatchObject({
    accessibilityLabel: 'Refresh history',
    accessibilityState: { disabled: false, busy: false },
    onPress,
  });
  const glyph = React.Children.toArray(idle.props.children({ pressed: false }).props.children)[0];
  expect(glyph).toMatchObject({ type: AppIcon, props: { name: 'refresh', size: 20 } });
  const busy = HeaderActionButton({ action: { ...action, busy: true } });
  expect(busy.props.disabled).toBe(true);
  expect(busy.props.accessibilityState).toEqual({ disabled: true, busy: true });
  expect(busy.props.children.type).toBe(ActivityIndicator);
});
