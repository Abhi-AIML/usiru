/** Browser shims jsdom lacks. Imported by the web tests. */
import { vi } from 'vitest';

export function installBrowserShims() {
  window.matchMedia ??= (q) => ({
    matches: q.includes('reduce'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  });
  globalThis.matchMedia = window.matchMedia;
  // jsdom's rAF never fires without a visual renderer, so always use a timer.
  window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 0);
  globalThis.requestAnimationFrame = window.requestAnimationFrame;
  document.body.innerHTML = '<div id="announcer"></div><div id="toasts"></div>';
  return vi;
}
