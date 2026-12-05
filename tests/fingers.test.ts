import { describe, expect, it } from 'vitest';
import { Fingers, MOUSE } from '../src/client/touchFingers';

const FIRE = { turns: true };
const USE = { turns: false };

describe('what each finger does', () => {
  it('lets one thumb move and the other turn the view at the same time', () => {
    const fingers = new Fingers();
    expect(fingers.land(1, 'left', null)).toEqual({ job: 'stick', turns: false });
    expect(fingers.land(2, 'right', null)).toEqual({ job: 'look', turns: true });
    // Both stay what they were however the other moves or lifts.
    expect(fingers.get(1)?.job).toBe('stick');
    fingers.lift(2);
    expect(fingers.get(1)?.job).toBe('stick');
  });

  it('keeps the stick for the first finger on the left', () => {
    const fingers = new Fingers();
    fingers.land(1, 'left', null);
    // A second finger on the left turns the view instead of taking the stick over.
    expect(fingers.land(2, 'left', null)).toEqual({ job: 'look', turns: true });
  });

  it('gives a finger that cannot help nothing to do', () => {
    const fingers = new Fingers();
    fingers.land(1, 'left', null);
    fingers.land(2, 'right', null);
    expect(fingers.land(3, 'right', null)).toEqual({ job: 'ignored', turns: false });
  });

  it('lets a hunter hold the stick, turn the view and fire with a third finger', () => {
    const fingers = new Fingers();
    fingers.land(1, 'left', null);
    fingers.land(2, 'right', null);
    expect(fingers.land(3, 'right', FIRE)).toEqual({ job: 'button', turns: false });
  });

  it('lets a thumb on Fire aim as well, when no other finger is turning', () => {
    const fingers = new Fingers();
    fingers.land(1, 'left', null);
    expect(fingers.land(2, 'right', FIRE)).toEqual({ job: 'button', turns: true });
    // With Fire turning the view, a finger on the screen does not fight it.
    expect(fingers.land(3, 'right', null)).toEqual({ job: 'ignored', turns: false });
  });

  it('does not turn the view from a plain button', () => {
    const fingers = new Fingers();
    expect(fingers.land(1, 'right', USE)).toEqual({ job: 'button', turns: false });
  });

  it('gives the stick back when its finger lifts', () => {
    const fingers = new Fingers();
    fingers.land(1, 'left', null);
    expect(fingers.lift(1)?.job).toBe('stick');
    expect(fingers.lift(1)).toBeUndefined();
    expect(fingers.land(2, 'left', null).job).toBe('stick');
  });
});

describe('fingers the screen has lost', () => {
  it('lets go of a finger whose end was never reported', () => {
    const fingers = new Fingers();
    fingers.land(1, 'left', null);
    fingers.land(2, 'right', null);
    // Finger 1 was taken by a system gesture. Only finger 2 is still down.
    expect(fingers.keepOnly([2])).toEqual([{ id: 1, finger: { job: 'stick', turns: false } }]);
    expect(fingers.get(1)).toBeUndefined();
    expect(fingers.get(2)?.job).toBe('look');
    // The stick can be picked up again at once.
    expect(fingers.land(3, 'left', null).job).toBe('stick');
  });

  it('keeps every finger that is still down', () => {
    const fingers = new Fingers();
    fingers.land(1, 'left', null);
    fingers.land(2, 'right', null);
    expect(fingers.keepOnly([1, 2])).toEqual([]);
  });

  it('does not drop the mouse for missing from a list of touches', () => {
    const fingers = new Fingers();
    fingers.land(MOUSE, 'left', null);
    expect(fingers.keepOnly([])).toEqual([]);
    expect(fingers.get(MOUSE)?.job).toBe('stick');
  });

  it('can let go of everything at once, as when the menu opens', () => {
    const fingers = new Fingers();
    fingers.land(1, 'left', null);
    fingers.land(2, 'right', FIRE);
    expect(fingers.clear().map((f) => f.finger.job)).toEqual(['stick', 'button']);
    expect(fingers.get(1)).toBeUndefined();
  });
});
