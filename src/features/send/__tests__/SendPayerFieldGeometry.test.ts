import type { ViewStyle } from 'react-native';
import { createStyles } from '@ui/components/AccountIdentityCard/styles';
import { defaultTheme } from '@ui/theme';
import { createAssetPickerStyles } from '../../assets/assetPickerStyles';
import { SendPayerCard } from '../SendPayerCard';

it('aligns the sender field to the adjacent asset field without limiting large text', () => {
  const ids = createStyles(defaultTheme);
  const assets = createAssetPickerStyles(defaultTheme);
  const payer: ViewStyle = { ...ids.card, ...ids.fieldCard };
  const asset: ViewStyle = { ...assets.row, ...assets.flowTrigger };
  for (const key of ['padding', 'gap', 'minHeight', 'borderWidth', 'borderRadius', 'borderColor', 'backgroundColor'] as const) {
    expect(payer[key]).toBe(asset[key]);
  }
  expect(payer.padding).toBe(defaultTheme.spacing.md);
  expect(payer.paddingVertical).toBeUndefined();
  expect(payer.height).toBeUndefined();
});

it('uses a standard-size avatar and only shows the disclosure on an available chooser', () => {
  const props = { name: 'Savings', address: 'GTEST', active: true };
  const field = SendPayerCard({ ...props, canChoose: true }).props;
  expect(field.presentation).toBe('field');
  expect(field.avatar.props.size).toBeUndefined();
  expect(field.trailing.props.name).toBe('chevronDown');
  expect(SendPayerCard(props).props.trailing).toBeUndefined();
  expect(SendPayerCard({ ...props, canChoose: true, active: false }).props.trailing).toBeUndefined();
});
