import { describe, expect, it } from 'vitest';
import { createForest, type Activity, type Forest } from '../src/forest/layout';
import { direction, EYE_HEIGHT, hitShape, RANGE, SHAPES, traceShot, type DeerLook, type Target } from '../src/forest/shooting';
import { surface } from './support/models';

const open: Forest = { spots: [], mushrooms: [], obstacles: [], scenery: [] };
/** A deer 8 m ahead of the shooter, seen from its side. */
const deer = (extra: Partial<Target> = {}): Target => ({
  look: 'doe', x: 0, z: -8, heading: Math.PI / 2, activity: null, elapsed: 0, ...extra,
});

/** Shoots from the origin at a point `forward` along a side-on deer and `up` high. */
function shootAt(forward: number, up: number, targets: (Target | null)[] = [deer()], forest = open) {
  const from = { x: 0, y: EYE_HEIGHT, z: 0 };
  // The deer faces -X, so forward along its body is towards -X.
  const to = { x: -forward - from.x, y: up - from.y, z: -8 };
  const length = Math.hypot(to.x, to.y, to.z);
  return traceShot(forest, from, { x: to.x / length, y: to.y / length, z: to.z / length }, targets);
}

describe('hunters as targets', () => {
  const hunter = { look: 'hunter' as const, x: 0, z: -8, heading: 0, activity: null, elapsed: 0 };
  const from = { x: 0, y: EYE_HEIGHT, z: 0 };
  /** Aims at a height on the hunter, 8 m away. */
  const aim = (x: number, y: number) => {
    const length = Math.hypot(x, y - EYE_HEIGHT, 8);
    return traceShot(open, from, { x: x / length, y: (y - EYE_HEIGHT) / length, z: -8 / length }, [hunter]).hit;
  };
  const at = (y: number) => aim(0, y);

  it('are hit in the chest and the head, and missed above the hood or by the side', () => {
    expect(at(1.2)).toBe(0);
    expect(at(1.7)).toBe(0);
    expect(at(2.4)).toBeNull();
    expect(aim(0.6, 1.2)).toBeNull();
  });
});

describe('aiming', () => {
  it('matches the way the camera looks', () => {
    expect(direction(0, 0).z).toBeCloseTo(-1);
    expect(direction(Math.PI / 2, 0).x).toBeCloseTo(-1);
    expect(direction(0, 0.5).y).toBeGreaterThan(0.4);
  });

  it('hits the body, the head and the legs', () => {
    expect(shootAt(0, 0.95).hit).toBe(0);
    expect(shootAt(0.84, 1.48).hit).toBe(0);
    expect(shootAt(-0.54, 0.36).hit).toBe(0);
  });

  it('misses above, beside and under the belly', () => {
    expect(shootAt(0, 1.55).hit).toBeNull();
    expect(shootAt(1.5, 1.2).hit).toBeNull();
    expect(shootAt(-1.1, 0.95).hit).toBeNull();
    expect(shootAt(-0.08, 0.4).hit).toBeNull();
  });

  it('follows the head down while a deer eats', () => {
    const eating = [deer({ activity: 'graze', elapsed: 2 })];
    expect(shootAt(1.08, 0.38, eating).hit).toBe(0);
    expect(shootAt(0.9, 1.5, eating).hit).toBeNull();
    expect(shootAt(1.08, 0.38).hit).toBeNull();
    // The head comes up again before the doe's animation ends.
    expect(shootAt(0.9, 1.48, [deer({ activity: 'graze', elapsed: 5.5 })]).hit).toBe(0);
  });

  it('takes the nearest deer', () => {
    const near = deer({ z: -5 });
    const from = { x: 0, y: 0.95, z: 0 };
    expect(traceShot(open, from, direction(0, 0), [deer(), near]).hit).toBe(1);
  });

  it('ignores deer that cannot be hit', () => {
    expect(shootAt(0, 0.95, [null]).hit).toBeNull();
  });

  it('is stopped by a trunk, the ground and its range', () => {
    const trunk: Forest = { ...open, obstacles: [{ x: 0, z: -4, radius: 0.5, cover: { radius: 0.25, height: 6 } }] };
    const blocked = shootAt(0, 0.95, [deer()], trunk);
    expect(blocked.hit).toBeNull();
    expect(blocked.end.z).toBeCloseTo(-3.75, 1);
    expect(traceShot(open, { x: 0, y: 1.65, z: 0 }, direction(0, -0.5), []).end.y).toBeCloseTo(0);
    expect(traceShot(open, { x: 0, y: 1.65, z: 0 }, direction(0, 0), []).end.z).toBeCloseTo(-RANGE);
  });

  it('flies over a low rock', () => {
    const rock: Forest = { ...open, obstacles: [{ x: 0, z: -4, radius: 0.9, cover: { radius: 0.65, height: 0.9 } }] };
    expect(shootAt(0, 1.15, [deer()], rock).hit).toBe(0);
  });

  it('has cover on every trunk in the forest', () => {
    const forest = createForest();
    const solid = forest.scenery.filter((p) => !p.outside && /Tree/.test(p.model));
    for (const tree of solid) {
      const found = forest.obstacles.find((o) => o.x === tree.x && o.z === tree.z);
      expect(found?.cover?.height, tree.model).toBeGreaterThan(2);
    }
  });
});

describe('hit shapes against the 3D models', () => {
  const cases: [DeerLook, string, number, Activity | null][] = [
    ['doe', 'Idle', 0.5, null],
    ['doe', 'Walk', 0.25, null],
    ['doe', 'Eating', 0.4, 'graze'],
    ['doe', 'Attack_Headbutt', 0.35, 'rub'],
    ['stag', 'Idle', 0.5, null],
    ['stag', 'Walk', 0.25, null],
    ['stag', 'Eating', 0.4, 'graze'],
    ['stag', 'Attack_Headbutt', 0.35, 'rub'],
  ];

  it.each(cases)('%s during %s covers what is drawn, and not much more', async (look, clip, at, activity) => {
    const points = await surface(look, clip, at);
    const moving = clip === 'Walk';
    const balls = hitShape(look, activity, at * SHAPES[look].eating, moving);
    // Distance outside the shape, judged from the side, which is the widest view.
    const outside = (forward: number, up: number) =>
      Math.min(...balls.map(([f, u, r]) => Math.hypot(forward - f, up - u) - r));
    const covered = points.filter((p) => outside(p.forward, p.up) <= 0.07).length / points.length;
    expect(covered).toBeGreaterThan(0.85);
    // No ball floats far from the model. Swinging legs are given extra reach.
    for (const [forward, up, radius] of moving ? [] : balls) {
      const nearest = Math.min(...points.map((p) => Math.hypot(p.forward - forward, p.up - up)));
      expect(nearest, `ball at ${forward}, ${up}`).toBeLessThan(radius + 0.05);
    }
  }, 30_000);
});
