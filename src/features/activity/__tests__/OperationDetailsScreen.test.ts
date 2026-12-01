jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));

import React from 'react';
import { Text, View } from 'react-native';
import { createLocalization } from '../../../locale/localization';
import { defaultTheme } from '../../../ui/theme';
import { DetailCacheStatus } from '../OperationDetailsScreen';
import { createStyles } from '../OperationDetailsScreen.styles';

describe('OperationDetailsScreen freshness notice', () => {
  it('shows one concise failure notice after a failed reload', () => {
    const root = DetailCacheStatus({
      refreshing: false,
      refreshFailed: true,
      t: createLocalization('en').t,
      styles: createStyles(defaultTheme),
    });
    expect(root?.type).toBe(View);
    expect(React.Children.toArray(root?.props.children)[0]).toMatchObject({
      type: Text,
      props: { children: 'Unable to refresh activity.' },
    });
  });

  it('hides routine revalidation copy', () => {
    expect(DetailCacheStatus({
      refreshing: true,
      refreshFailed: false,
      t: createLocalization('en').t,
      styles: createStyles(defaultTheme),
    })).toBeNull();
  });
});
