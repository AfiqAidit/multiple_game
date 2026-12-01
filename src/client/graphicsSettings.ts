// The low-graphics choice in the menu, and noticing when a laptop is struggling.

const KEY = 'antler-low-graphics';
/** Seconds of play over which speed is judged. */
const WINDOW = 6;
/** Fewer frames a second than this counts as struggling. */
export const SLOW_FPS = 28;
/** A longer gap means the tab was in the background, not that drawing is slow. */
const PAUSE = 0.2;

/** Returns a function to call every frame. It answers true, once, if drawing is slow. */
export function createSlowWatch(): (dt: number) => boolean {
  let time = 0;
  let frames = 0;
  let told = false;
  return (dt) => {
    if (told || dt <= 0 || dt >= PAUSE) return false;
    time += dt;
    frames++;
    if (time < WINDOW) return false;
    told = frames / time < SLOW_FPS;
    time = frames = 0;
    return told;
  };
}

export function bindGraphics(apply: (low: boolean) => void): { readonly low: boolean } {
  const box = document.getElementById('low-graphics') as HTMLInputElement;
  let low = false;
  try {
    low = localStorage.getItem(KEY) === 'yes';
  } catch {
    // Storage is blocked, so start with full graphics.
  }
  box.checked = low;
  apply(low);
  box.addEventListener('change', () => {
    low = box.checked;
    apply(low);
    box.blur();
    try {
      localStorage.setItem(KEY, low ? 'yes' : 'no');
    } catch {
      // The choice then lasts only until the page is closed.
    }
  });
  return {
    get low() {
      return low;
    },
  };
}
