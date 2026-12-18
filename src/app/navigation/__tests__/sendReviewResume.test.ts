import {
  createSendReviewResumeStore,
  ordinarySendRouteKey,
  sendReviewResumeInitialState,
  type SendResumeDestination,
} from '../sendReviewResume';

const destination: SendResumeDestination = {
  routeAccountId: 'source-id', payerId: 'payer-id', payerAddress: 'GPAYER',
  selectedAccountId: 'source-id', networkId: 'stellar-testnet',
  draft: { asset: { kind: 'native', code: 'XLM' }, destination: 'GRECIPIENT', amount: '10', memoType: 'text', memoValue: 'private memo' },
  expiresAtUnixSeconds: 100,
};

it('hands off the exact in-memory draft only after actual background and clears it once consumed', () => {
  const store = createSendReviewResumeStore();
  store.capture(destination, 2);
  expect(store.afterBackground(2)).toBeUndefined();
  expect(store.afterBackground(3)).toEqual(destination);
  store.capture(undefined, 3);
  expect(store.afterBackground(4)).toBeUndefined();
  expect(createSendReviewResumeStore().afterBackground(4)).toBeUndefined();
});

it('places no recipient, amount or authorization in restored navigation parameters', () => {
  const initial = sendReviewResumeInitialState(destination.routeAccountId);
  expect(initial).toEqual({
    index: 0, routes: [{
      name: 'main', state: { index: 0, routes: [{
        name: 'home', state: { index: 1, routes: [
          { name: 'home' }, { name: 'send-form', params: { accountId: 'source-id', resumeReview: true } },
        ] },
      }] },
    }],
  });
});

it('binds only an ordinary Send route key, never payment links or an asset-route', () => {
  const state = (params: object) => ({
    routes: [{ name: 'main', state: { routes: [{ name: 'home', state: {
      routes: [{ name: 'send-form', key: 'send-first', params }],
    } }] } }],
  });
  expect(ordinarySendRouteKey(state({ accountId: 'source-id' }))).toBe('send-first');
  expect(ordinarySendRouteKey(state({ accountId: 'source-id', requestIntent: {} }))).toBeUndefined();
  expect(ordinarySendRouteKey(state({ accountId: 'source-id', initialAsset: {} }))).toBeUndefined();
  expect(ordinarySendRouteKey(state({ accountId: 'source-id', requestPayerAddress: 'GSOURCE' }))).toBeUndefined();
});
