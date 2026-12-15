import React from 'react';
import { Text } from 'react-native';

import { createLocalization } from '../../../locale/localization';
import { defaultTheme } from '../../../ui/theme';
import { REFERENCE_AGREEMENT_VERSION, TermsScreen } from '../TermsScreen';

jest.mock('@fresnica/ui-native', () => ({ Screen: () => null, Button: () => null }));
jest.mock('../../../ui/theme', () => {
  const actual = jest.requireActual('../../../ui/theme') as typeof import('../../../ui/theme');
  return {
    ...actual,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => {
  const actual = jest.requireActual('../../../locale/localization') as typeof import('../../../locale/localization');
  return { useLocalization: () => actual.createLocalization('en') };
});

type ContentProps = { children?: React.ReactNode; accessibilityRole?: string; onPress?: () => void };
function descendants(node: React.ReactNode): React.ReactElement<ContentProps>[] {
  if (!React.isValidElement<ContentProps>(node)) return [];
  return [node, ...React.Children.toArray(node.props.children).flatMap(descendants)];
}
function renderedText(node: React.ReactNode) {
  return descendants(node).filter(element => element.type === Text);
}
const t = createLocalization('en').t;

it('shows only pending reference status and never a published legal agreement or acceptance action', () => {
  const node = TermsScreen({ onBack: jest.fn() });
  expect(REFERENCE_AGREEMENT_VERSION).toBe('20260713');
  expect(renderedText(node).map(line => line.props.children)).toEqual([
    t('settings.termsUnavailable'),
    t('settings.termsPendingApproval'),
    [t('settings.termsReferenceVersion'), ': ', REFERENCE_AGREEMENT_VERSION],
    t('settings.termsNotAccepted'),
  ]);
  expect(descendants(node).every(element => !element.props.onPress)).toBe(true);
});

it('shows the official host and retries only when a user taps Open support website', () => {
  const onRetrySupport = jest.fn();
  const node = TermsScreen({ onBack: jest.fn(), supportError: true, onRetrySupport });
  expect(renderedText(node).map(line => line.props.children)).toEqual([t('settings.supportOpenFailed'), 'fchain.io']);
  expect(onRetrySupport).not.toHaveBeenCalled();
  descendants(node).find(element => element.props.onPress === onRetrySupport)?.props.onPress?.();
  expect(onRetrySupport).toHaveBeenCalledTimes(1);
});

it.each(['en', 'zh', 'zh-TW'] as const)('has localized support and reference copy for %s', language => {
  const t = createLocalization(language).t;
  expect(t('settings.supportOpenFailed')).not.toBe('settings.supportOpenFailed');
  expect(t('settings.termsReferenceVersion')).not.toBe('settings.termsReferenceVersion');
  expect(t('settings.termsPendingApproval')).not.toBe('settings.termsPendingApproval');
  expect(t('settings.termsNotAccepted')).not.toBe('settings.termsNotAccepted');
});

it('renders approved long-form content as separate accessible read-only paragraphs', () => {
  const longText = 'Legal detail '.repeat(500);
  const node = TermsScreen({
    onBack: jest.fn(),
    approvedDocument: {
      version: '20261104',
      title: 'Approved for test only',
      sections: [
        { kind: 'heading', text: 'Scope' },
        { kind: 'paragraph', text: longText },
      ],
    },
  });
  const lines = renderedText(node);
  expect(lines.filter(line => line.props.accessibilityRole === 'header').map(line => line.props.children))
    .toEqual(['Approved for test only', 'Scope']);
  expect(lines.some(line => line.props.accessibilityRole === 'text' && line.props.children === longText)).toBe(true);
  expect(lines.some(line => line.props.children === t('settings.termsNotAccepted'))).toBe(true);
  expect(descendants(node).every(element => !element.props.onPress)).toBe(true);
});

it('keeps malformed documents fail-closed with no legal paragraphs or accept controls', () => {
  const node = TermsScreen({ onBack: jest.fn(), approvedDocument: { version: '20261104', title: '', sections: [] } });
  expect(renderedText(node).map(line => line.props.children)).toEqual([
    t('settings.termsUnavailable'),
    t('settings.termsInvalidDocument'),
    [t('settings.termsReferenceVersion'), ': ', REFERENCE_AGREEMENT_VERSION],
    t('settings.termsNotAccepted'),
  ]);
  expect(descendants(node).every(element => !element.props.onPress)).toBe(true);
});
