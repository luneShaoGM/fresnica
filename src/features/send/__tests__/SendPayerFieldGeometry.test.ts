import type { ViewStyle } from 'react-native';
import { createStyles } from '@ui/components/AccountIdentityCard/styles';
import { defaultTheme } from '@ui/theme';
import { SendPayerCard } from '../SendPayerCard';

it('keeps compact payer fields aligned to the address input without limiting large text', () => {
  const ids = createStyles(defaultTheme);
  const payer: ViewStyle = { ...ids.card, ...ids.fieldCard, ...ids.inlineField };
  expect(payer.minHeight).toBe(52);
  expect(ids.inlineIdentity.flexWrap).toBe('wrap');
  expect(payer.height).toBeUndefined();
});

it('uses a compact avatar and only shows the disclosure on an available chooser', () => {
  const props = { name: 'Savings', address: 'GTEST', active: true };
  const field = SendPayerCard({ ...props, canChoose: true }).props;
  expect(field.presentation).toBe('inline-field');
  expect(field.avatar.props.size).toBe(32);
  expect(field.trailing.props.name).toBe('chevronDown');
  expect(SendPayerCard(props).props.trailing).toBeUndefined();
  expect(SendPayerCard({ ...props, canChoose: true, active: false }).props.trailing).toBeUndefined();
});
