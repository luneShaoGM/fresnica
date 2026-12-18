import { createContext } from 'react';
import type { InitialState, NavigationState, PartialState } from '@react-navigation/native';
import type { SendReviewDraft } from '../../features/send/SendFlowScreen';

export type SendResumeDestination = SendReviewDraft & Readonly<{
  routeAccountId: string;
  payerId: string;
  payerAddress: string;
  networkId: string;
  selectedAccountId: string;
}>;

export type SendReviewResume = Readonly<{
  destination?: SendResumeDestination;
  capture: (destination?: SendResumeDestination) => void;
}>;

export const SendReviewResumeContext = createContext<SendReviewResume | undefined>(undefined);

// One mounted application session. Never persist a review, credential or
// authorization in this slot; only remember ordinary Send form fields.
export function createSendReviewResumeStore() {
  let entry: { destination: SendResumeDestination; backgroundRevision: number } | undefined;
  return {
    capture(destination: SendResumeDestination | undefined, backgroundRevision: number) {
      entry = destination ? { destination, backgroundRevision } : undefined;
    },
    afterBackground(backgroundRevision: number) {
      return entry && backgroundRevision > entry.backgroundRevision ? entry.destination : undefined;
    },
  };
}

type RouteState = NavigationState | PartialState<NavigationState>;

export function ordinarySendRouteKey(state?: RouteState): string | undefined {
  const root = state?.routes[state.index ?? 0];
  const tab = root?.state?.routes[root.state.index ?? 0];
  const page = tab?.state?.routes[tab.state.index ?? 0];
  const p = page?.params;
  if (root?.name !== 'main' || tab?.name !== 'home' || page?.name !== 'send-form' || !p ||
      ('initialAsset' in p && p.initialAsset !== undefined) ||
      ('requestIntent' in p && p.requestIntent !== undefined) ||
      ('requestPayerAddress' in p && p.requestPayerAddress !== undefined)) return undefined;
  return 'accountId' in p && typeof p.accountId === 'string' ? page.key : undefined;
}

export function sendReviewResumeInitialState(accountId: string): InitialState {
  return {
    index: 0, routes: [{ name: 'main', state: {
      index: 0, routes: [{ name: 'home', state: {
        index: 1, routes: [{ name: 'home' }, { name: 'send-form', params: { accountId, resumeReview: true } }],
      } }],
    } }],
  };
}
