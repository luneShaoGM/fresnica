import type { InitialState, NavigationState, PartialState } from '@react-navigation/native';

import type { FexReturnTab, SettingsStackParamList } from './navigationTypes';

// Resume ordinary destinations only, not credential prompts, account-scoped
// routes, navigation params, IDs, drafts, or any authorization state.
const settingsPages = [
  'settings-home', 'general-settings', 'language-settings', 'theme-settings', 'image-theme-settings',
  'advanced-settings', 'network-settings', 'accounts-settings', 'address-book',
  'security-settings', 'privacy-settings', 'connected-dapps', 'terms', 'about',
] as const satisfies readonly (keyof SettingsStackParamList)[];

type SettingsPage = typeof settingsPages[number];
export type SettingsResumePath = readonly SettingsPage[];
export const fexOrigin = 'https://fex.fresnica.com';
export const fexBrowserUrl = fexOrigin + '/';
export function isFexReturnTab(value: unknown): value is FexReturnTab {
  return value === 'home' || value === 'activity' || value === 'settings';
}

type ForegroundDestination =
  | Readonly<{ kind: 'settings'; path: SettingsResumePath }>
  | Readonly<{ kind: 'fex'; returnTab?: FexReturnTab }>;

export type ForegroundResume = Readonly<{
  destination?: ForegroundDestination;
  capture: (destination: ForegroundDestination | undefined) => void;
}>;

function isSettingsPage(name: string): name is SettingsPage {
  return settingsPages.some(page => page === name);
}

type RouteState = NavigationState | PartialState<NavigationState>;

export function captureSettingsResume(state?: RouteState): SettingsResumePath | undefined {
  const root = state?.routes[state.index ?? 0];
  if (root?.name !== 'main') return;
  const tab = root.state?.routes[root.state.index ?? 0];
  if (tab?.name !== 'settings') return;
  const routes = tab.state?.routes.slice(0, (tab.state.index ?? 0) + 1);
  if (!routes?.length) return ['settings-home'];

  const path: SettingsPage[] = [];
  for (const { name } of routes) {
    if (!isSettingsPage(name)) break;
    path.push(name);
  }
  // Deep navigation can enter an ordinary Settings page without its initial
  // route. Include the Settings root so Back is still meaningful on resume.
  if (path[0] !== 'settings-home') path.unshift('settings-home');
  return path;
}

export function settingsResumeInitialState(path: SettingsResumePath): InitialState {
  return {
    index: 0, routes: [{
      name: 'main', state: {
        index: 0, routes: [{
          name: 'settings', state: {
            index: path.length - 1,
            routes: path.map(name => ({ name })),
          },
        }],
      },
    }],
  };
}

export function captureForegroundDestination(state?: RouteState): ForegroundDestination | undefined {
  const path = captureSettingsResume(state);
  if (path) return { kind: 'settings', path };

  const root = state?.routes[state.index ?? 0];
  if (root?.name !== 'main') return undefined;
  const tab = root.state?.routes[root.state.index ?? 0];
  if (tab?.name !== 'dapps') return undefined;
  const page = tab.state?.routes[tab.state.index ?? 0];
  if (page?.name !== 'dapp-browser' || !page.params || !('url' in page.params) ||
      page.params.url !== fexBrowserUrl) return undefined;

  const returnTab = 'fexReturnTab' in page.params ? page.params.fexReturnTab : undefined;
  return isFexReturnTab(returnTab) ? { kind: 'fex', returnTab } : { kind: 'fex' };
}

export function foregroundInitialState(destination: ForegroundDestination): InitialState {
  if (destination.kind === 'settings') return settingsResumeInitialState(destination.path);
  // Reopen just the public FEX URL. Never restore WebView data, grants or approvals.
  return {
    index: 0, routes: [{
      name: 'main', state: {
        index: 0, routes: [{
          name: 'dapps', state: {
            index: 1,
            routes: [
              { name: 'dapps' },
              {
                name: 'dapp-browser',
                params: { url: fexBrowserUrl, resumed: true, ...(destination.returnTab ? { fexReturnTab: destination.returnTab } : {}) },
              },
            ],
          },
        }],
      },
    }],
  };
}
