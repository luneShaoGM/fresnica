import type { InitialState } from '@react-navigation/native';
import { captureForegroundDestination, captureSettingsResume, fexBrowserUrl, foregroundInitialState, settingsResumeInitialState } from '../foregroundResume';

function state(tab: string, routes: InitialState['routes']): InitialState {
  return {
    index: 0,
    routes: [{ name: 'main', state: {
      index: 1,
      routes: [{ name: 'home' }, { name: tab, state: { index: routes.length - 1, routes } }],
    } }],
  };
}

test('reconstructs fresh Settings back navigation without forwarding navigation parameters', () => {
  const original = state('settings', [
    { name: 'settings-home' }, { name: 'general-settings' },
    { name: 'language-settings', params: { source: 'not-a-destination' } },
  ]);
  const path = captureSettingsResume(original);
  expect(path).toEqual(['settings-home', 'general-settings', 'language-settings']);
  expect(settingsResumeInitialState(path!)).toEqual({
    index: 0,
    routes: [{ name: 'main', state: {
      index: 0,
      routes: [{ name: 'settings', state: {
        index: 2,
        routes: [{ name: 'settings-home' }, { name: 'general-settings' }, { name: 'language-settings' }],
      } }],
    } }],
  });
});

test('resumes Image Theme as a fresh destination without restoring image selection', () => {
  const oldRoutes = [
    { name: 'settings-home' }, { name: 'general-settings' }, { name: 'theme-settings' },
    { name: 'image-theme-settings', params: { imageUri: 'file:///fixture.jpg', selection: 'discard' } },
  ];
  const destination = captureForegroundDestination(state('settings', oldRoutes));
  const path = oldRoutes.map(route => ({ name: route.name }));
  expect(destination).toEqual({ kind: 'settings', path: path.map(route => route.name) });
  expect(foregroundInitialState(destination!).routes[0].state?.routes[0].state?.routes).toEqual(path);
});

test('drops unapproved Settings destinations and anything after them in the old stack', () => {
  const path = captureSettingsResume(state('settings', [
    { name: 'settings-home' }, { name: 'accounts-settings' },
    { name: 'account-details', params: { accountId: 'fixture' } },
    { name: 'recovery-material', params: { accountId: 'fixture' } },
  ]));
  expect(path).toEqual(['settings-home', 'accounts-settings']);
  expect(captureSettingsResume(state('settings', [{ name: 'change-passphrase' }]))).toEqual(['settings-home']);
  expect(captureSettingsResume(state('dapps', [{ name: 'connected-dapps' }]))).toBeUndefined();
  expect(captureSettingsResume({ routes: [{ name: 'request-deep-link' }] })).toBeUndefined();
});

test('reopens only the fixed FEX address and keeps its original back destination', () => {
  const old = state('dapps', [
    { name: 'dapps', params: { scannedUrl: 'https://other.example.org' } },
    { name: 'dapp-browser', params: { url: fexBrowserUrl, fexReturnTab: 'home', approval: 'never-restore' } },
  ]);
  const destination = captureForegroundDestination(old);
  expect(destination).toEqual({ kind: 'fex', returnTab: 'home' });
  const initial = foregroundInitialState(destination!);
  expect(initial.routes[0].state?.routes[0].state?.routes).toEqual([
    { name: 'dapps' },
    { name: 'dapp-browser', params: { url: fexBrowserUrl, fexReturnTab: 'home', resumed: true } },
  ]);
  expect(captureForegroundDestination(initial)).toEqual(destination);
});

test.each([
  'https://fex.fresnica.com.example.org/',
  fexBrowserUrl + '?private=example',
  'https://other.example.org/',
])('does not reopen arbitrary URLs or carry private URL parameters (%s)', url => {
  expect(captureForegroundDestination(state('dapps', [{ name: 'dapp-browser', params: { url } }]))).toBeUndefined();
});
