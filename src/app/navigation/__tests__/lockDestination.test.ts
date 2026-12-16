import type { NavigationState, PartialState } from '@react-navigation/native';
import { captureLockDestination, lockDestinationInitialState } from '../lockDestination';

function stack(tab: string, page: string, params?: object, previous?: string): PartialState<NavigationState> {
  return {
    index: 0,
    routes: [{ name: 'main', state: {
      index: 1,
      routes: [{ name: 'unused' }, { name: tab, key: 'old-tab', state: {
        index: previous ? 1 : 0,
        routes: [...(previous ? [{ name: previous, params: { old: true } }] : []), { name: page, params, key: 'old-page' }],
      } }],
    } }],
  };
}

it.each(['home', 'activity', 'dapps'])('restores a fresh %s root without copying navigation data', tab => {
  const location = captureLockDestination(stack(tab, tab, undefined, 'untrusted-history'));
  expect(location).toEqual({ tab });
  expect(lockDestinationInitialState(location!)).toEqual({
    index: 0, routes: [{ name: 'main', state: {
      index: 0, routes: [{ name: tab, state: { index: 0, routes: [{ name: tab }] } }],
    } }],
  });
});

it('rebuilds ordinary Settings with its own Back entry, not the old stack or params', () => {
  const location = captureLockDestination(stack('settings', 'language-settings', undefined, 'account-details'));
  expect(location).toEqual({ tab: 'settings', page: 'language-settings' });
  expect(lockDestinationInitialState(location!)).toEqual({
    index: 0, routes: [{ name: 'main', state: {
      index: 0, routes: [{ name: 'settings', state: {
        index: 1, routes: [{ name: 'settings-home' }, { name: 'language-settings' }],
      } }],
    } }],
  });
});

it.each([
  ['settings', 'complete-account-backup'], ['settings', 'recovery-material'],
  ['settings', 'advanced-settings'], ['settings', 'session-logs'],
  ['settings', 'change-passphrase'], ['settings', 'connected-dapps'], ['home', 'request'],
  ['home', 'send-form'], ['home', 'swap'], ['home', 'asset-details'],
  ['activity', 'operation-details'], ['dapps', 'dapp-browser'],
])('does not even project %s/%s to a parent on unlock', (tab, page) => {
  expect(captureLockDestination(stack(tab, page, undefined, tab))).toBeUndefined();
});

it('does not capture pending ingress, incomplete route state or a root other than main', () => {
  expect(captureLockDestination(stack('dapps', 'dapps', { openFex: true }))).toBeUndefined();
  expect(captureLockDestination(stack('dapps', 'dapps', { scannedUrl: 'https://example.test' }))).toBeUndefined();
  expect(captureLockDestination({ routes: [{ name: 'main' }] })).toBeUndefined();
  expect(captureLockDestination({ routes: [{ name: 'request-deep-link' }] })).toBeUndefined();
});

it('restores plain Discover after FEX or scan ingress is cleared, without retaining keys', () => {
  const cleared = { openFex: undefined, scannedUrl: undefined, fexReturnTab: undefined };
  const location = captureLockDestination(stack('dapps', 'dapps', cleared));
  expect(location).toEqual({ tab: 'dapps' });
  expect(JSON.stringify(lockDestinationInitialState(location!))).not.toMatch(/openFex|scannedUrl|fexReturnTab/);
  expect(captureLockDestination(stack('dapps', 'dapps', { ...cleared, openFex: true }))).toBeUndefined();
});
