// Keeps the page from being zoomed by accident while playing, and keeps the game usable
// if it is anyway. A double tap or a pinch must never leave the controls out of reach.
import { zoomBox, type ZoomBox } from './touchMath';

const FIXED = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
/** Both limits set to 1 make a browser put a zoomed page back to normal. */
const RESET = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
/** Shortest time between two attempts to put the zoom back. */
const RETRY_MS = 1500;
/** Two taps this close together are a double tap, which browsers turn into a zoom. */
const DOUBLE_TAP_MS = 350;

function viewportTag(): HTMLMetaElement {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'viewport';
    document.head.append(meta);
  }
  return meta;
}

/** Tags that need their own taps, so text can still be selected and boxes opened. */
const FORM = 'input, select, textarea, summary, label, a';

/**
 * Stops pinch and double-tap zoom, and calls `onChange` whenever the part of the page in
 * view changes because it was zoomed anyway (with the box to draw into, or null once back
 * to normal). Safe to call more than once.
 */
export function lockZoom(onChange: (box: ZoomBox | null, scale: number) => void): void {
  const meta = viewportTag();
  meta.content = FIXED;

  // iPhones ignore the limits above for a pinch, but these events can be cancelled.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }

  // A second tap soon after the first is a double tap. While a round is on screen it is
  // cancelled, which also cancels the click, so only outside the menu's own controls.
  let lastEnd = 0;
  document.addEventListener(
    'touchend',
    (event) => {
      const now = performance.now();
      const double = now - lastEnd < DOUBLE_TAP_MS;
      lastEnd = now;
      const target = event.target instanceof Element ? event.target : null;
      if (double && event.cancelable && document.documentElement.classList.contains('playing') && !target?.closest(FORM)) {
        event.preventDefault();
      }
    },
    { passive: false },
  );

  const view = window.visualViewport;
  if (!view) return;
  let lastReset = 0;
  const check = () => {
    const box = zoomBox(view.scale, view.offsetLeft, view.offsetTop, view.width, view.height);
    onChange(box, box ? view.scale : 1);
    const now = performance.now();
    if (box && now - lastReset > RETRY_MS) {
      lastReset = now;
      meta.content = RESET;
      setTimeout(() => (meta.content = FIXED), 120);
    }
  };
  view.addEventListener('resize', check);
  view.addEventListener('scroll', check);
}
