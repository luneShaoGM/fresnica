/** @jest-environment node */
import { runInNewContext } from 'node:vm';
import { dappPageAppearanceScript, readDappPageAppearance } from '../pageAppearance';

function page(body: string, canvas = 'transparent', app?: string, isMainFrame = true, image = 'none') {
  const postMessage = jest.fn();
  const bodyElement = { color: body, image };
  const htmlElement = { color: canvas };
  const appElement = app == null ? undefined : {
    color: app, getBoundingClientRect: () => ({ width: 400, height: 800, left: 0, top: 0, bottom: 800 }),
  };
  const callbacks: Array<() => void> = [];
  const win = {
    top: {}, self: {}, location: { protocol: 'https:' },
    ReactNativeWebView: { postMessage },
    document: { body: bodyElement, documentElement: htmlElement, querySelector: () => appElement },
    innerWidth: 400, innerHeight: 800,
    getComputedStyle: (element: { color: string; image?: string }) => ({
      backgroundImage: element.image ?? 'none', backgroundColor: element.color,
    }),
    setTimeout: (callback: () => void) => callbacks.push(callback),
    addEventListener: jest.fn(),
  };
  if (isMainFrame) win.top = win.self;
  runInNewContext(dappPageAppearanceScript, { window: win });
  const flush = () => callbacks.splice(0).forEach(callback => callback());
  flush();
  return { postMessage, bodyElement, win, flush };
}

it.each([
  ['rgb(16, 19, 18)', 'transparent', undefined, '101312'],
  ['rgb(250, 250, 250)', 'transparent', undefined, 'fafafa'],
  ['rgba(0, 0, 0, 0)', 'rgb(27, 29, 28)', undefined, '1b1d1c'],
  ['rgb(255, 255, 255)', 'transparent', 'rgb(18, 18, 18)', '121212'],
  ['rgba(1, 2, 3, 0.5)', 'transparent', undefined, 'default'],
] as const)('samples solid page backgrounds (expected %s %s %s → %s)', (body, canvas, shell, expected) => {
  const { postMessage } = page(body, canvas, shell);
  expect(postMessage).toHaveBeenCalledTimes(1);
  expect(readDappPageAppearance(postMessage.mock.calls[0][0])).toEqual(
    expected === 'default' ? 'default' : { solidBackground: '#' + expected },
  );
});

it('publishes a changed color, deduplicates the same color, and skips child frames', () => {
  const { postMessage, bodyElement, win, flush } = page('rgb(16, 19, 18)');
  const onPopState = win.addEventListener.mock.calls.find(([event]) => event === 'popstate')?.[1] as () => void;
  onPopState();
  flush();
  expect(postMessage).toHaveBeenCalledTimes(1);
  bodyElement.color = 'rgb(242, 242, 242)';
  onPopState();
  flush();
  expect(readDappPageAppearance(postMessage.mock.calls[1][0])).toEqual({ solidBackground: '#' + 'f2f2f2' });
  expect(page('rgb(0, 0, 0)', 'transparent', undefined, false).postMessage).not.toHaveBeenCalled();
});

it('rejects raw colors, arbitrary payloads and extra values', () => {
  for (const message of [
    '', 'FRESNICA_PAGE_APPEARANCE:rgb(0, 0, 0)', 'FRESNICA_PAGE_APPEARANCE:dark:more',
    '{"source":"FREIGHTER_EXTERNAL_MSG_REQUEST","type":"SUBMIT_TRANSACTION"}',
  ]) expect(readDappPageAppearance(message)).toBeUndefined();
});

it('uses only a light/dark fallback for gradients, images and translucent layers over opaque canvas', () => {
  const decode = (result: ReturnType<typeof page>) => readDappPageAppearance(result.postMessage.mock.calls[0][0]);
  expect(decode(page('rgb(28, 28, 28)', 'transparent', undefined, true, 'linear-gradient(red, blue)'))).toBe('dark');
  expect(decode(page('transparent', 'rgb(244, 242, 238)', undefined, true, 'url(canvas.png)'))).toBe('light');
  expect(decode(page('rgba(10, 14, 16, 0.8)', 'rgb(24, 24, 24)'))).toBe('dark');
});

it('accepts only canonical six-digit RGB instead of arbitrary CSS values', () => {
  const prefix = 'FRESNICA_PAGE_APPEARANCE:';
  expect(readDappPageAppearance(prefix + '#' + 'e6dfd3')).toEqual({ solidBackground: '#' + 'e6dfd3' });
  for (const color of ['fff', 'fffffff0', 'ggffee', 'abcdef;color:red', 'ABCDEF']) {
    expect(readDappPageAppearance(prefix + '#' + color)).toBeUndefined();
  }
});

it('resamples the final canvas color after a long transition and ignores unrelated transitions', () => {
  const { postMessage, bodyElement, win, flush } = page('rgb(120, 120, 120)');
  const finish = (target: object, propertyName: string) => {
    for (const [name, callback] of win.addEventListener.mock.calls) {
      if (name === 'transitionend') callback({ target, propertyName });
    }
    flush();
  };
  bodyElement.color = 'rgb(0, 0, 0)';
  finish({}, 'background-color');
  finish(bodyElement, 'opacity');
  expect(postMessage).toHaveBeenCalledTimes(1);
  finish(bodyElement, 'background-color');
  expect(postMessage).toHaveBeenLastCalledWith('FRESNICA_PAGE_APPEARANCE:#000000');
});
