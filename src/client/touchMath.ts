// The arithmetic behind the on-screen controls, kept free of the page so it can be tested.

/** Whether the touch controls should be used: a touch screen, or `?touch=1` for testing on a computer. */
export function wantsTouch(search: string, coarse: boolean): boolean {
  const asked = new URLSearchParams(search).get('touch');
  if (asked === '0') return false;
  return asked === '1' || coarse;
}

/** Thumb travel, as a share of the ring's radius, that counts as no push at all. */
export const DEAD_ZONE = 0.18;
/** Pushing out past this share of the ring starts a run. */
export const RUN_ON = 0.92;
/** The run stops only when the knob comes back in past this share, so it does not flicker. */
export const RUN_OFF = 0.74;

export interface StickReading {
  /** -1 (back) to 1 (forward). */
  forward: number;
  /** -1 (left) to 1 (right). */
  right: number;
  run: boolean;
  /** Where the knob is drawn, in pixels from the centre of the ring. Never beyond the ring. */
  knob: { x: number; y: number };
  /** How far out the knob is, 0 to 1. */
  push: number;
}

/**
 * Turns the thumb's offset from where it first landed (screen pixels, y down) into movement.
 * The room only uses the direction and walk or run, so the push decides between those two:
 * the inside of the ring walks and the edge runs.
 */
export function readStick(dx: number, dy: number, radius: number, running = false): StickReading {
  const distance = Math.hypot(dx, dy);
  const reach = Math.min(distance, radius);
  const scale = distance > 0 ? reach / distance : 0;
  const knob = { x: dx * scale, y: dy * scale };
  const push = reach / radius;
  if (push < DEAD_ZONE) return { forward: 0, right: 0, run: false, knob, push };
  return {
    forward: -dy / distance || 0,
    right: dx / distance || 0,
    run: push >= (running ? RUN_OFF : RUN_ON),
    knob,
    push,
  };
}

/** Where to put the ring so that all of it stays on screen when the thumb lands at (x, y). */
export function anchorStick(x: number, y: number, radius: number, width: number, height: number, margin = 8) {
  const keep = (value: number, size: number) =>
    Math.max(radius + margin, Math.min(value, Math.max(size - radius - margin, radius + margin)));
  return { x: keep(x, width), y: keep(y, height) };
}

/** Radians of turn for each pixel the finger drags across the right half of the screen. */
export const LOOK_SPEED = 0.0048;

/**
 * How far a drag of (dx, dy) pixels turns the view: to the right and upwards are positive.
 * When the page is zoomed in, a finger moves `zoom` times fewer page pixels for the same
 * distance on the glass, so the drag is scaled back to feel the same.
 */
export function lookTurn(dx: number, dy: number, speed = LOOK_SPEED, zoom = 1) {
  return { yaw: -dx * speed * zoom, pitch: -dy * speed * zoom };
}

/** A page zoomed in by more than this is treated as zoomed. Smaller values are rounding. */
export const ZOOMED = 1.02;

export interface ZoomBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The part of the page that is in view when it has been zoomed in, which is where the
 * controls must be drawn to stay reachable. Nothing when the page is not zoomed.
 */
export function zoomBox(scale: number, left: number, top: number, width: number, height: number): ZoomBox | null {
  return scale > ZOOMED ? { left, top, width, height } : null;
}
