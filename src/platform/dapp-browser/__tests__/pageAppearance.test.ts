/** @jest-environment node */
import { runInNewContext } from 'node:vm';
import { dappPageAppearanceScript, readDappPageAppearance } from '../pageAppearance';

function page(body: string, canvas = 'transparent', app?: string, isMainFrame = true) {
  const postMessage = jest.fn();
  const bodyElement = { color: body };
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
    getComputedStyle: (element: { color: string }) => ({ backgroundImage: 'none', backgroundColor: element.color }),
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
  ['rgb(16, 19, 18)', 'transparent', undefined, 'dark'],
  ['rgb(250, 250, 250)', 'transparent', undefined, 'light'],
  ['rgba(0, 0, 0, 0)', 'rgb(27, 29, 28)', undefined, 'dark'],
  ['rgb(255, 255, 255)', 'transparent', 'rgb(18, 18, 18)', 'dark'],
  ['rgba(1, 2, 3, 0.5)', 'transparent', undefined, 'default'],
] as const)('samples solid page backgrounds (expected %s %s %s → %s)', (body, canvas, shell, expected) => {
  const { postMessage } = page(body, canvas, shell);
  expect(postMessage).toHaveBeenCalledTimes(1);
  expect(readDappPageAppearance(postMessage.mock.calls[0][0])).toBe(expected);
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
  expect(readDappPageAppearance(postMessage.mock.calls[1][0])).toBe('light');
  expect(page('rgb(0, 0, 0)', 'transparent', undefined, false).postMessage).not.toHaveBeenCalled();
});

it('rejects raw colors, arbitrary payloads and extra values', () => {
  for (const message of [
    '', 'FRESNICA_PAGE_APPEARANCE:rgb(0, 0, 0)', 'FRESNICA_PAGE_APPEARANCE:dark:more',
    '{"source":"FREIGHTER_EXTERNAL_MSG_REQUEST","type":"SUBMIT_TRANSACTION"}',
  ]) expect(readDappPageAppearance(message)).toBeUndefined();
});
