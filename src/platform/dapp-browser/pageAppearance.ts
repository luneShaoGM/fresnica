import type { DappPageAppearance } from '@capabilities/dapp-interaction/browserTransport';

const prefix = 'FRESNICA_PAGE_APPEARANCE:';

// A webpage may influence only this cosmetic hint. Only canonical RGB or a
// fixed fallback is accepted, never a URL or arbitrary fields, and callers still verify native frame origin.
export function readDappPageAppearance(message: string): DappPageAppearance | undefined {
  if (message === prefix + 'light') return 'light';
  if (message === prefix + 'dark') return 'dark';
  if (message === prefix + 'default') return 'default';
  const solidBackground = message.slice(prefix.length);
  if (message.startsWith(prefix) && /^#[0-9a-f]{6}$/.test(solidBackground)) {
    return { solidBackground: solidBackground as `#${string}` };
  }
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
  function readBackground(element) {
    if (!element) return;
    var style = window.getComputedStyle(element);
    var image = style.backgroundImage !== "none";
    var match = /^rgba?\\(\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)(?:\\s*,\\s*(\\d*\\.?\\d+))?\\s*\\)$/i.exec(style.backgroundColor);
    if (style.backgroundColor === "transparent") return { obscuresCanvas: image };
    if (!match) return { obscuresCanvas: true };
    var alpha = match[4] === undefined ? 1 : Number(match[4]);
    if (alpha < 1) return { obscuresCanvas: image || alpha > 0 };
    var rgb = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (rgb.some(function (value) { return value < 0 || value > 255; })) return { obscuresCanvas: true };
    return { rgb: rgb, obscuresCanvas: image };
  }
  function tone(rgb) {
    function linear(value) {
      var channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    }
    var luminance = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
    return luminance < 0.179 ? "dark" : "light";
  }
  function pageColor() {
    var elements = [shell(), doc.body, doc.documentElement];
    var canMatchExactly = true;
    for (var i = 0; i < elements.length; i++) {
      var background = readBackground(elements[i]);
      if (!background) continue;
      canMatchExactly = canMatchExactly && !background.obscuresCanvas;
      if (background.rgb) {
        if (!canMatchExactly) return tone(background.rgb);
        return "#" + background.rgb.map(function (channel) {
          return ("0" + Math.round(channel).toString(16)).slice(-2);
        }).join("");
      }
    }
    return "default";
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
    var color = pageColor();
    if (previous === color) return;
    previous = color;
    bridge.postMessage(${JSON.stringify(prefix)} + color);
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
  // A transition can outlast the first sample without another attribute change.
  window.addEventListener("transitionend", function (event) {
    if (event.propertyName !== "background-color" || event.pseudoElement) return;
    if (event.target === doc.body || event.target === doc.documentElement || event.target === shell()) schedule();
  }, true);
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
