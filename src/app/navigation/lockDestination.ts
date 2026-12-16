import type { InitialState, NavigationState, PartialState } from '@react-navigation/native';
import { settingsResumeInitialState } from './foregroundResume';
import type { SettingsStackParamList } from './navigationTypes';

const ordinarySettingsPages = [
  'settings-home', 'general-settings', 'language-settings', 'theme-settings',
  'privacy-settings', 'terms', 'about',
] as const satisfies readonly (keyof SettingsStackParamList)[];

type SettingsPage = (typeof ordinarySettingsPages)[number];
type RouteState = NavigationState | PartialState<NavigationState>;

// Unlike same-process foreground resume, unlock never reopens even a known
// public browser. Only fixed route names can survive, with no navigation data.
type LockDestination =
  | Readonly<{ tab: 'home' | 'activity' | 'dapps' }>
  | Readonly<{ tab: 'settings'; page: SettingsPage }>;

export type LockResume = Readonly<{
  destination?: LockDestination;
  capture: (destination?: LockDestination) => void;
}>;

function active(state?: RouteState) {
  return state?.routes[state.index ?? 0];
}

function hasLiveParams(params?: object): boolean {
  // Navigation retains undefined keys after a route consumes an ingress intent.
  return !!params && Object.values(params).some(value => value !== undefined);
}

export function captureLockDestination(state?: RouteState): LockDestination | undefined {
  const root = active(state);
  if (root?.name !== 'main' || hasLiveParams(root.params)) return;
  const tab = active(root.state);
  const page = active(tab?.state);
  // Do not infer an uninitialized child destination or project a parent path
  // from a sensitive screen. A root with a pending ingress is not plain either.
  if (!page || hasLiveParams(page.params)) return;
  if (tab?.name === 'settings') {
    const safePage = ordinarySettingsPages.find(name => name === page.name);
    return safePage ? { tab: 'settings', page: safePage } : undefined;
  }
  if ((tab?.name === 'home' || tab?.name === 'activity' || tab?.name === 'dapps') && tab.name === page.name) {
    return { tab: tab.name };
  }
}

export function lockDestinationInitialState(destination: LockDestination): InitialState {
  if (destination.tab === 'settings') {
    return settingsResumeInitialState(
      destination.page === 'settings-home' ? ['settings-home'] : ['settings-home', destination.page],
    );
  }
  return {
    index: 0, routes: [{
      name: 'main', state: {
        index: 0, routes: [{ name: destination.tab, state: { index: 0, routes: [{ name: destination.tab }] } }],
      },
    }],
  };
}
