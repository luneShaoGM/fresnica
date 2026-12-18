import type { DappPageAppearance } from '@capabilities/dapp-interaction/browserTransport';

const prefix = 'FRESNICA_PAGE_APPEARANCE:';

// A webpage may influence only this cosmetic hint. No raw color, URL, or
// arbitrary fields are accepted, and callers still verify native frame origin.
export function readDappPageAppearance(message: string): DappPageAppearance | undefined {
  if (message === prefix + 'light') return 'light';
  if (message === prefix + 'dark') return 'dark';
  if (message === prefix + 'default') return 'default';
  return undefined;
}

// Observe the document canvas and full-height app shell after styles load.
// Do not sample cards, dialogs, images, cross-frame content or computed text.
export const dappPageAppearanceScript = `
(function () {
  if (window.top !== window.self || window.location.protocol !== "https:") return;
  var bridge = window.ReactNativeWebView;
  var doc = window.document;
  if (!bridge || typeof bridge.postMessage !== "function" || !doc.body || window.__fresnicaAppearance) return;
  window.__fresnicaAppearance = true;
  var previous;
  var pending;
  function solidTone(element) {
    if (!element) return;
    var style = window.getComputedStyle(element);
    if (style.backgroundImage !== "none") return;
    var match = /^rgba?\\(\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)(?:\\s*,\\s*(\\d*\\.?\\d+))?\\s*\\)$/i.exec(style.backgroundColor);
    if (!match || (match[4] !== undefined && Number(match[4]) < 0.98)) return;
    function linear(value) {
      var channel = Math.min(255, Number(value)) / 255;
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    }
    var luminance = 0.2126 * linear(match[1]) + 0.7152 * linear(match[2]) + 0.0722 * linear(match[3]);
    return luminance < 0.179 ? "dark" : "light";
  }
  function shell() {
    var element = doc.querySelector("#root, #__next, #app");
    if (!element) return;
    var rect = element.getBoundingClientRect();
    if (rect.width >= window.innerWidth * 0.85 && rect.height >= window.innerHeight * 0.85 &&
        rect.left <= 16 && rect.top <= 16 && rect.bottom >= window.innerHeight * 0.85) return element;
  }
  function publish() {
    pending = undefined;
    if (window.document !== doc) return;
    var tone = solidTone(shell()) || solidTone(doc.body) || solidTone(doc.documentElement) || "default";
    if (previous === tone) return;
    previous = tone;
    bridge.postMessage(${JSON.stringify(prefix)} + tone);
  }
  function schedule() {
    if (pending !== undefined) return;
    pending = window.setTimeout(publish, 120);
  }
  if (typeof MutationObserver === "function") {
    var observer = new MutationObserver(schedule);
    var attributes = { attributes: true };
    observer.observe(doc.documentElement, attributes);
    observer.observe(doc.body, attributes);
    var root = doc.querySelector("#root, #__next, #app");
    if (root && root !== doc.body) observer.observe(root, attributes);
  }
  window.addEventListener("load", schedule, { once: true });
  window.addEventListener("pageshow", schedule);
  window.addEventListener("popstate", schedule);
  window.addEventListener("resize", schedule);
  var media = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
  if (media && media.addEventListener) media.addEventListener("change", schedule);
  schedule();
})();
true;
`;
