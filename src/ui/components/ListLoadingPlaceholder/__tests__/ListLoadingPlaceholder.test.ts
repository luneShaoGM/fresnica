import { ActivityIndicator } from 'react-native';
import { ListLoadingPlaceholder } from '../ListLoadingPlaceholder';

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual<typeof import('@ui/theme')>('@ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});

it('announces one indeterminate loading state and keeps the static rows out of accessibility traversal', () => {
  const loading = ListLoadingPlaceholder({ title: 'Loading assets', message: 'Please wait.' });
  expect(loading.props).toMatchObject({
    accessible: true,
    accessibilityRole: 'progressbar',
    accessibilityState: { busy: true },
    accessibilityLabel: 'Loading assets Please wait.',
  });
  const rows = loading.props.children[2];
  expect(rows.props).toMatchObject({
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  });
  expect(rows.props.children).toHaveLength(3);
  expect(rows.props.children.some((row: { type: unknown }) => row.type === ActivityIndicator)).toBe(false);
});
