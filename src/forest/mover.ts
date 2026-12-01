// How a body moves through the forest. Players and computer deer both go through
// this one function, so nothing about the movement can give a player away.
import { PLAY_RADIUS, type Activity, type Obstacle } from './layout';

export interface Species {
  walk: number;
  run: number;
  /** Radians per second. */
  turn: number;
  /** Metres per second, per second. */
  accel: number;
  radius: number;
}

export const DEER: Species = { walk: 1.5, run: 6.5, turn: 3.6, accel: 9, radius: 0.55 };
export const HUNTER: Species = { walk: 2.2, run: 4.6, turn: 9, accel: 18, radius: 0.4 };
/** A hunter with no bolts left, running for their life. Still slower than a deer, but quicker to turn. */
export const FLEEING: Species = { ...HUNTER, run: 5.8 };

/** Seconds each activity lasts. */
export const DURATION: Record<Activity, number> = { graze: 6, drink: 6.6, rub: 3.2, look: 3.3, headbutt: 0.8 };

export interface Intent {
  /** Desired direction on the ground. Zero means stand still. */
  x: number;
  z: number;
  run: boolean;
  activity?: Activity;
  /** A point to turn towards before the activity starts. */
  look?: { x: number; z: number };
  /**
   * Keep facing this way whatever direction is walked, for first-person
   * control. Without it the body turns towards where it is going, like a deer.
   */
  face?: number;
}

export const STAND: Intent = { x: 0, z: 0, run: false };

export interface Mover {
  species: Species;
  x: number;
  z: number;
  /** Facing direction in radians. 0 looks towards -Z. */
  heading: number;
  /** Direction of motion, which differs from the facing when strafing. */
  travel: number;
  speed: number;
  activity: Activity | null;
  activityLeft: number;
  /** An activity that starts once the body has stopped and turned. */
  pending: { activity: Activity; look?: { x: number; z: number } } | null;
  /** The activity that finished during the latest tick, if one did. */
  completed: Activity | null;
}

export function createMover(species: Species, x: number, z: number, heading = 0): Mover {
  return {
    species,
    x,
    z,
    heading,
    travel: heading,
    speed: 0,
    activity: null,
    activityLeft: 0,
    pending: null,
    completed: null,
  };
}

export const headingTowards = (x: number, z: number) => Math.atan2(-x, -z);

/** The shortest signed angle from one heading to another. */
export const turnBetween = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function moveBody(mover: Mover, intent: Intent, obstacles: Obstacle[], dt: number): void {
  const { species } = mover;
  const moving = Math.hypot(intent.x, intent.z) > 0.01;
  let target = 0;

  const strafing = intent.face !== undefined;
  if (intent.face !== undefined) mover.heading = intent.face;

  mover.completed = null;
  if (moving) {
    mover.activity = null;
    mover.pending = null;
  } else if (intent.activity && mover.activity !== intent.activity) {
    mover.activity = null;
    mover.pending = { activity: intent.activity, look: intent.look };
  }

  if (moving && strafing) {
    mover.travel = headingTowards(intent.x, intent.z);
    target = intent.run ? species.run : species.walk;
  } else if (moving) {
    const turn = turnBetween(mover.heading, headingTowards(intent.x, intent.z));
    const limit = species.turn * dt;
    mover.heading += Math.max(-limit, Math.min(limit, turn));
    // Slow down for sharp turns, like an animal would.
    target = (intent.run ? species.run : species.walk) * Math.max(0.3, Math.cos(turn));
  }

  const change = species.accel * dt;
  mover.speed += Math.max(-change, Math.min(change, target - mover.speed));

  if (mover.pending && mover.speed < 0.2 && turnToLook(mover, dt)) {
    mover.activity = mover.pending.activity;
    mover.activityLeft = DURATION[mover.activity];
    mover.pending = null;
  }
  if (mover.activity) {
    mover.activityLeft -= dt;
    if (mover.activityLeft <= 0) {
      mover.completed = mover.activity;
      mover.activity = null;
    }
  }

  if (!strafing) mover.travel = mover.heading;
  mover.x -= Math.sin(mover.travel) * mover.speed * dt;
  mover.z -= Math.cos(mover.travel) * mover.speed * dt;
  keepClear(mover, obstacles);
}

/** Turns towards what the pending activity is aimed at. True once facing it. */
function turnToLook(mover: Mover, dt: number): boolean {
  const look = mover.pending?.look;
  // Standing right on the point, there is no direction to face.
  if (!look || Math.hypot(look.x - mover.x, look.z - mover.z) < 0.5) return true;
  const turn = turnBetween(mover.heading, headingTowards(look.x - mover.x, look.z - mover.z));
  const limit = mover.species.turn * dt;
  mover.heading += Math.max(-limit, Math.min(limit, turn));
  return Math.abs(turn) <= 0.25;
}

/** Pushes a body out of solid objects and back inside the playing area. */
export function keepClear(mover: Mover, obstacles: Obstacle[]): void {
  const { radius } = mover.species;
  for (const o of obstacles) {
    const dx = mover.x - o.x;
    const dz = mover.z - o.z;
    const reach = o.radius + radius;
    const distance = Math.hypot(dx, dz);
    if (distance >= reach || distance === 0) continue;
    mover.x = o.x + (dx / distance) * reach;
    mover.z = o.z + (dz / distance) * reach;
  }
  const out = Math.hypot(mover.x, mover.z);
  const limit = PLAY_RADIUS - radius;
  if (out > limit) {
    mover.x *= limit / out;
    mover.z *= limit / out;
  }
}

/** Stops bodies from standing inside each other, sharing the push equally. */
export function separate(movers: Mover[]): void {
  for (let i = 0; i < movers.length; i++) {
    for (let j = i + 1; j < movers.length; j++) {
      const a = movers[i];
      const b = movers[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const reach = a.species.radius + b.species.radius;
      const distance = Math.hypot(dx, dz);
      if (distance >= reach || distance === 0) continue;
      const push = (reach - distance) / 2 / distance;
      a.x -= dx * push;
      a.z -= dz * push;
      b.x += dx * push;
      b.z += dz * push;
    }
  }
}
