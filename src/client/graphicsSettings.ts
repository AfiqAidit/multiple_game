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

/**
 * Wires up the Low graphics box. Until someone has chosen, `lowByDefault` decides,
 * which phones and tablets use because their graphics chips are the weakest.
 */
export function bindGraphics(apply: (low: boolean) => void, lowByDefault = false): { readonly low: boolean } {
  const box = document.getElementById('low-graphics') as HTMLInputElement;
  let low = lowByDefault;
  try {
    const chosen = localStorage.getItem(KEY);
    if (chosen !== null) low = chosen === 'yes';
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
