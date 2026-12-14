import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { DEFAULT_GENERAL_PREFERENCES } from '@capabilities/preferences/generalPreferences';
import { ListRow } from '@ui/components';
import { SelectField } from '@ui/components/SelectField';
import { NativeFiatEstimate } from '@features/valuation/NativeFiatEstimate';
import { GeneralSettingsScreen } from '../GeneralSettingsScreen';
import { AdvancedSettingsScreen } from '../AdvancedSettingsScreen';
import { NetworkManagement } from '../NetworkManagement';

const mockUpdate = jest.fn();

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../../../locale', () => ({
  useLocalization: () => jest.requireActual('../../../locale/localization').createLocalization('en'),
}));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
jest.mock('../generalPreferences', () => ({
  useGeneralPreferences: () => ({
    preferences: jest.requireActual('@capabilities/preferences/generalPreferences').DEFAULT_GENERAL_PREFERENCES,
    controller: { update: mockUpdate },
  }),
}));
jest.mock('react', () => ({ ...jest.requireActual('react'), useState: (initial: unknown) => [initial, jest.fn()] }));
type Props = {
  children?: React.ReactNode;
  title?: string;
  subtitle?: string;
  label?: string;
  value?: string;
  options?: readonly { value: string; label: string }[];
  onValueChange?: (value: string) => void;
  onPress?: () => void;
  section?: string;
  style?: StyleProp<ViewStyle>;
};
function nodes(node: React.ReactNode): React.ReactElement<Props>[] {
  if (!React.isValidElement<Props>(node)) return [];
  if (React.isValidElement<React.ComponentProps<typeof NativeFiatEstimate>>(node) && node.type === NativeFiatEstimate && node.props.children) return [node as React.ReactElement<Props>, ...nodes(node.props.children(undefined))];
  return [node, ...React.Children.toArray(node.props.children).flatMap(nodes)];
}
it('General opens Language/Theme and exposes real persisted preference controls', () => {
  mockUpdate.mockClear();
  const onOpenLanguage = jest.fn(),
    onOpenTheme = jest.fn();
  const all = nodes(GeneralSettingsScreen({ onBack: jest.fn(), onOpenLanguage, onOpenTheme }));
  const rows = all.filter(n => n.type === ListRow);
  rows.find(n => n.props.title === 'Language')?.props.onPress?.();
  rows.find(n => n.props.title === 'Theme')?.props.onPress?.();
  expect(onOpenLanguage).toHaveBeenCalledTimes(1);
  expect(onOpenTheme).toHaveBeenCalledTimes(1);
  const currency = all.find(n => n.type === SelectField);
  expect(currency?.props.value).toBe(DEFAULT_GENERAL_PREFERENCES.currency);
  expect(currency?.props.options?.map(option => option.value)).toEqual(['USD', 'EUR', 'CNY']);
  expect(mockUpdate).not.toHaveBeenCalled();
  currency?.props.onValueChange?.('EUR');
  expect(mockUpdate).toHaveBeenCalledWith({ currency: 'EUR' });
  expect(DEFAULT_GENERAL_PREFERENCES.reserveDisplay).toBe(true);
});
it('Advanced exposes Network and version without duplicate About, and shows no fictitious mode switch if management is unavailable', () => {
  const onOpenNetwork = jest.fn();
  const all = nodes(AdvancedSettingsScreen({ onBack: jest.fn(), onOpenNetwork }));
  all.find(n => n.type === ListRow && n.props.title === 'Network')?.props.onPress?.();
  expect(onOpenNetwork).toHaveBeenCalledTimes(1);
  expect(all.some(n => n.type === ListRow && n.props.title === 'About')).toBe(false);
  expect(all.some(n => n.type === NetworkManagement)).toBe(false);
  for (const title of ['App version', 'Change log', 'Device identifier', 'Session logs'])
    expect(all.find(n => n.type === ListRow && n.props.title === title)?.props.onPress).toBeUndefined();
  expect(all.some(n => n.props.title === 'Change log' || n.props.title === 'Session ID')).toBe(false);
});


it('puts the fresh rate beside its label in the preference card; offline replaces it with one notice outside the card', () => {
  const root = GeneralSettingsScreen({onBack: jest.fn(), onOpenLanguage: jest.fn()});
  const quote = nodes(root).find(node => node.type === NativeFiatEstimate);
  if (!React.isValidElement<React.ComponentProps<typeof NativeFiatEstimate>>(quote) || !quote.props.children) throw new Error('missing quote group');
  const blocks = (element: React.ReactElement) => React.Children.toArray((element.props as {children?: React.ReactNode}).children)
    .filter((c): c is React.ReactElement<Props> => React.isValidElement<Props>(c));
  const fresh = blocks(quote.props.children({amount:'0.45',source:'CoinGecko',updatedAt:1700000000000}));
  const empty = blocks(quote.props.children(undefined));
  expect(fresh).toHaveLength(1);
  const text = (node:React.ReactNode):string => !React.isValidElement<Props>(node) ? typeof node === 'string' ? node : '' : React.Children.toArray(node.props.children).map(text).join('');
  expect(text(fresh[0])).toContain('1 XLM ≈ $ 0.45');
  expect(text(fresh[0])).toContain('CoinGecko');
  const quoteLayout = blocks(fresh[0]).find(node => text(node).includes('1 XLM'));
  if (!quoteLayout) throw new Error('missing quote layout');
  const [header, description, source] = blocks(quoteLayout);
  expect(blocks(header!)).toHaveLength(2);
  expect(StyleSheet.flatten(header?.props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
  expect(text(description)).toBeTruthy();
  expect(text(source)).toContain('CoinGecko');
  expect(StyleSheet.flatten(quoteLayout.props.style)?.flexDirection).toBeUndefined();
  expect(empty).toHaveLength(2);
  expect(text(empty[0])).not.toContain('1 XLM');
  expect(text(empty[1])).toContain('unavailable');
});
