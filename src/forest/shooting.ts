// Where a crossbow bolt goes. No drawing code, so the room decides every shot.
// Deer are approximated by overlapping balls measured from the 3D models, and
// `tests/shooting.test.ts` checks them against those models.
import type { Activity, Forest } from './layout';

/** Heights in metres, to the top of the ears, antlers or hood. */
export const MODEL_HEIGHT = { doe: 1.7, stag: 2.2, hunter: 1.85 } as const;
export const EYE_HEIGHT = 1.65;
export const RANGE = 60;

export type DeerLook = 'doe' | 'stag';

export interface Target {
  look: DeerLook | 'hunter';
  x: number;
  z: number;
  heading: number;
  activity: Activity | null;
  /** Seconds since the activity began. */
  elapsed: number;
  /** Walking or running, so the legs are swinging. */
  moving?: boolean;
}

/** Extra reach of each leg ball while the legs swing. */
const STRIDE = 0.1;

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** A ball on a deer: metres forward of its centre, height, radius. */
type Ball = [forward: number, up: number, radius: number];

interface Shape {
  body: Ball[];
  legs: Ball[];
  /** Neck and head, listed from the shoulders to the nose. */
  upright: Ball[];
  grazing: Ball[];
  charging: Ball[];
  /** Length of the eating animation in seconds. */
  eating: number;
}

export const SHAPES: Record<DeerLook, Shape> = {
  doe: {
    body: [
      [-0.42, 0.95, 0.28], [-0.14, 0.94, 0.3], [0.16, 0.94, 0.3], [0.42, 1.02, 0.28],
    ],
    legs: [
      [-0.5, 0.62, 0.17], [-0.54, 0.36, 0.13], [-0.55, 0.12, 0.12],
      [0.38, 0.64, 0.17], [0.38, 0.38, 0.13], [0.39, 0.12, 0.12],
    ],
    upright: [[0.55, 1.22, 0.22], [0.66, 1.43, 0.2], [0.84, 1.48, 0.2], [1.0, 1.4, 0.13]],
    grazing: [[0.62, 0.95, 0.23], [0.8, 0.76, 0.2], [0.96, 0.56, 0.19], [1.08, 0.38, 0.16]],
    charging: [[0.6, 1.14, 0.23], [0.78, 1.28, 0.21], [0.96, 1.24, 0.19], [1.1, 1.14, 0.15]],
    eating: 6,
  },
  stag: {
    body: [
      [-0.5, 1.0, 0.31], [-0.18, 0.98, 0.34], [0.16, 0.98, 0.34], [0.46, 1.08, 0.32],
    ],
    legs: [
      [-0.52, 0.66, 0.2], [-0.58, 0.38, 0.15], [-0.62, 0.13, 0.13],
      [0.46, 0.66, 0.2], [0.5, 0.38, 0.15], [0.52, 0.13, 0.13],
    ],
    upright: [[0.66, 1.3, 0.26], [0.8, 1.5, 0.23], [0.98, 1.5, 0.21], [1.14, 1.4, 0.15]],
    grazing: [[0.68, 1.0, 0.26], [0.84, 0.78, 0.22], [0.97, 0.55, 0.2], [1.08, 0.34, 0.17]],
    charging: [[0.7, 1.18, 0.27], [0.88, 1.33, 0.23], [1.08, 1.28, 0.2], [1.24, 1.18, 0.15]],
    eating: 12.08,
  },
};

/** A hunter on their feet: a column of balls, from the boots to the hood. Height, radius. */
const HUNTER_BALLS: Ball[] = [
  [0, 0.3, 0.2], [0, 0.65, 0.22], [0, 1.0, 0.26], [0, 1.3, 0.27], [0, 1.58, 0.22], [0, 1.74, 0.14],
];

const ramp = (value: number, from: number, to: number) => Math.max(0, Math.min((value - from) / (to - from), 1));

/** How far the head is lowered (0 to 1) at this point of the eating animation. */
function lowered(elapsed: number, length: number): number {
  const part = (elapsed % length) / length;
  return ramp(part, 0.02, 0.1) * (1 - ramp(part, 0.73, 0.83));
}

export function hitShape(look: DeerLook, activity: Activity | null, elapsed: number, moving = false): Ball[] {
  const shape = SHAPES[look];
  const legs = moving ? shape.legs.map(([f, u, r]): Ball => [f, u, r + STRIDE]) : shape.legs;
  const trunk = [...shape.body, ...legs];
  if (activity === 'rub' || activity === 'headbutt') return [...trunk, ...shape.charging];
  const down = activity === 'graze' || activity === 'drink' ? lowered(elapsed, shape.eating) : 0;
  const head = shape.upright.map(
    (up, i): Ball => up.map((value, k) => value + (shape.grazing[i][k] - value) * down) as Ball,
  );
  return [...trunk, ...head];
}

/** The direction a view with this yaw and pitch is looking. */
export function direction(yaw: number, pitch: number): Point {
  return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}

/** Distance along the ray to a ball, or Infinity if it misses. */
function toBall(from: Point, along: Point, x: number, y: number, z: number, radius: number): number {
  const dx = from.x - x;
  const dy = from.y - y;
  const dz = from.z - z;
  const b = dx * along.x + dy * along.y + dz * along.z;
  const c = dx * dx + dy * dy + dz * dz - radius * radius;
  const inside = b * b - c;
  if (inside < 0) return Infinity;
  const near = -b - Math.sqrt(inside);
  if (near >= 0) return near;
  return c <= 0 ? 0 : Infinity;
}

/** Distance to an upright post, such as a tree trunk. */
function toPost(from: Point, along: Point, x: number, z: number, radius: number, height: number): number {
  const a = along.x ** 2 + along.z ** 2;
  if (a < 1e-9) return Infinity;
  const dx = from.x - x;
  const dz = from.z - z;
  const b = dx * along.x + dz * along.z;
  const inside = b * b - a * (dx * dx + dz * dz - radius * radius);
  if (inside < 0) return Infinity;
  const near = (-b - Math.sqrt(inside)) / a;
  const y = from.y + along.y * near;
  return near >= 0 && y >= 0 && y <= height ? near : Infinity;
}

export interface Trace {
  /** Index of the deer that was hit. */
  hit: number | null;
  /** Where the bolt stopped. */
  end: Point;
}

/**
 * Follows a bolt until it meets a deer, a trunk, a rock or the ground. Entries
 * that are null cannot be hit.
 */
export function traceShot(forest: Forest, from: Point, along: Point, targets: (Target | null)[]): Trace {
  let distance = RANGE;
  if (along.y < 0) distance = Math.min(distance, -from.y / along.y);
  for (const o of forest.obstacles) {
    if (o.cover) distance = Math.min(distance, toPost(from, along, o.x, o.z, o.cover.radius, o.cover.height));
  }

  let hit: number | null = null;
  targets.forEach((target, index) => {
    if (!target) return;
    const x = -Math.sin(target.heading);
    const z = -Math.cos(target.heading);
    const balls =
      target.look === 'hunter' ? HUNTER_BALLS : hitShape(target.look, target.activity, target.elapsed, target.moving);
    for (const [forward, up, radius] of balls) {
      const found = toBall(from, along, target.x + x * forward, up, target.z + z * forward, radius);
      if (found < distance) {
        distance = found;
        hit = index;
      }
    }
  });

  return {
    hit,
    end: { x: from.x + along.x * distance, y: from.y + along.y * distance, z: from.z + along.z * distance },
  };
}
