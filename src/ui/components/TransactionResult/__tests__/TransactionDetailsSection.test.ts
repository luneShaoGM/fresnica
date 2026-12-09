import { Pressable, StyleSheet, Text } from 'react-native';
import { TransactionDetailAction } from '../TransactionDetailsSection';
import { defaultTheme } from '../../../theme';

jest.mock('@ui/theme', () => ({
  ...jest.requireActual('@ui/theme'),
  useThemedStyles: (create: (theme: typeof defaultTheme) => unknown) => create(jest.requireActual('@ui/theme').defaultTheme),
}));

it('uses the full action label and stretches it to the inner button width without a line cap', () => {
  const label = 'View transaction in explorer';
  const onPress = jest.fn();
  const button = TransactionDetailAction({ label, onPress });
  expect(button.type).toBe(Pressable);
  expect(button.props.accessibilityLabel).toBe(label);
  expect(button.props.onPress).toBe(onPress);
  const text = button.props.children;
  expect(text.type).toBe(Text);
  expect(text.props.children).toBe(label);
  expect(text.props.numberOfLines).toBeUndefined();
  expect(text.props.textBreakStrategy).toBe('simple');
  expect(StyleSheet.flatten(text.props.style)).toMatchObject({ alignSelf: 'stretch', flexShrink: 0 });
  expect(StyleSheet.flatten(button.props.style({ pressed: false }))).not.toHaveProperty('height');
});
