import { describe, expect, it } from 'vitest';
import {
  anchorStick,
  DEAD_ZONE,
  LOOK_SPEED,
  lookTurn,
  readStick,
  RUN_OFF,
  RUN_ON,
  wantsTouch,
  zoomBox,
  ZOOMED,
} from '../src/client/touchMath';

const R = 60;

describe('deciding to show the touch controls', () => {
  it('follows the screen type', () => {
    expect(wantsTouch('', true)).toBe(true);
    expect(wantsTouch('', false)).toBe(false);
  });

  it('can be forced on or off from the address', () => {
    expect(wantsTouch('?touch=1', false)).toBe(true);
    expect(wantsTouch('?room=ABCD&touch=1', false)).toBe(true);
    expect(wantsTouch('?touch=0', true)).toBe(false);
  });
});

describe('the analog stick', () => {
  it('does nothing inside the dead zone', () => {
    const idle = readStick(R * DEAD_ZONE * 0.9, 0, R);
    expect(idle).toMatchObject({ forward: 0, right: 0, run: false });
    expect(readStick(0, 0, R)).toMatchObject({ forward: 0, right: 0, run: false, push: 0 });
  });

  it('maps up to forward and right to right, as unit directions', () => {
    expect(readStick(0, -30, R)).toMatchObject({ forward: 1, right: 0 });
    expect(readStick(0, 30, R)).toMatchObject({ forward: -1, right: 0 });
    expect(readStick(30, 0, R)).toMatchObject({ forward: 0, right: 1 });
    const diagonal = readStick(-30, -30, R);
    expect(Math.hypot(diagonal.forward, diagonal.right)).toBeCloseTo(1);
    expect(diagonal.right).toBeLessThan(0);
    expect(diagonal.forward).toBeGreaterThan(0);
  });

  it('walks inside the ring and runs at the edge', () => {
    expect(readStick(0, -R * 0.6, R).run).toBe(false);
    expect(readStick(0, -R * (RUN_ON + 0.02), R).run).toBe(true);
  });

  it('runs when the thumb is dragged beyond the ring, and keeps the knob on the ring', () => {
    const far = readStick(300, 0, R);
    expect(far.run).toBe(true);
    expect(far.push).toBe(1);
    expect(far.knob.x).toBeCloseTo(R);
    expect(far.knob.y).toBeCloseTo(0);
    expect(far.right).toBe(1);
  });

  it('keeps running a little way back in, so it does not flicker', () => {
    const between = R * ((RUN_ON + RUN_OFF) / 2);
    expect(readStick(0, -between, R, false).run).toBe(false);
    expect(readStick(0, -between, R, true).run).toBe(true);
    expect(readStick(0, -R * (RUN_OFF - 0.05), R, true).run).toBe(false);
  });
});

describe('placing the stick', () => {
  it('puts the ring where the thumb landed when there is room', () => {
    expect(anchorStick(200, 300, R, 800, 400)).toEqual({ x: 200, y: 300 });
  });

  it('slides the ring in from the screen edges', () => {
    expect(anchorStick(5, 395, R, 800, 400)).toEqual({ x: R + 8, y: 400 - R - 8 });
  });

  it('survives a screen smaller than the ring', () => {
    const spot = anchorStick(10, 10, R, 100, 100);
    expect(Number.isFinite(spot.x)).toBe(true);
    expect(Number.isFinite(spot.y)).toBe(true);
  });
});

describe('looking around by dragging', () => {
  it('turns right and looks up like the mouse does', () => {
    const turn = lookTurn(100, -50);
    expect(turn.yaw).toBeCloseTo(-100 * LOOK_SPEED);
    expect(turn.pitch).toBeCloseTo(50 * LOOK_SPEED);
  });
});

describe('looking while zoomed in', () => {
  it('turns the same amount for the same movement of the finger', () => {
    // At 2x zoom a finger covers half as many page pixels, so each one turns twice as far.
    const plain = lookTurn(40, -20);
    const zoomed = lookTurn(20, -10, undefined, 2);
    expect(zoomed.yaw).toBeCloseTo(plain.yaw);
    expect(zoomed.pitch).toBeCloseTo(plain.pitch);
  });
});

describe('a page that has been zoomed in', () => {
  it('has no box to draw into at normal size, or at a rounding error above it', () => {
    expect(zoomBox(1, 0, 0, 812, 375)).toBeNull();
    expect(zoomBox(1.01, 0, 0, 812, 375)).toBeNull();
  });

  it('gives the part in view once zoomed, so the controls stay reachable', () => {
    expect(zoomBox(2, 120, 40, 406, 188)).toEqual({ left: 120, top: 40, width: 406, height: 188 });
    expect(zoomBox(ZOOMED + 0.01, 0, 0, 100, 50)).not.toBeNull();
  });
});
