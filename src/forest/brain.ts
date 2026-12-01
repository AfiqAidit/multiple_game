// Decides what a computer-controlled character does next.
import { PLAY_RADIUS, type Activity, type Forest, type Spot } from './layout';
import { STAND, type Intent, type Mover } from './mover';

/** How long, on average, a deer walks before it stops to eat the grass under it, in seconds. */
const GRAZE_EVERY = 30;

interface Goal {
  x: number;
  z: number;
  run: boolean;
  activity?: Activity;
  /** What to face while doing the activity. */
  face?: Spot;
}

export interface Brain {
  random: () => number;
  /** Whether this character visits activity spots. The hunter only patrols. */
  usesSpots: boolean;
  goal: Goal | null;
  pause: number;
  /** Seconds spent on the current goal, to give up if something is in the way. */
  elapsed: number;
}

export function createBrain(random: () => number, usesSpots = true): Brain {
  return { random, usesSpots, goal: null, pause: random() * 3, elapsed: 0 };
}

function chooseGoal(brain: Brain, forest: Forest): Goal {
  const { random } = brain;
  const run = random() < 0.08;
  if (brain.usesSpots && random() < 0.7) {
    const spot = forest.spots[Math.floor(random() * forest.spots.length)];
    const angle = random() * Math.PI * 2;
    return {
      x: spot.x + Math.cos(angle) * spot.stand,
      z: spot.z + Math.sin(angle) * spot.stand,
      run,
      activity: spot.activity,
      face: spot,
    };
  }
  const angle = random() * Math.PI * 2;
  const radius = Math.sqrt(random()) * (PLAY_RADIUS - 3);
  const activity = brain.usesSpots && random() < 0.5 ? (random() < 0.5 ? 'graze' : 'look') : undefined;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, run, activity };
}

/** A direction towards the goal that bends around solid objects. */
export function steer(mover: Mover, goal: { x: number; z: number }, forest: Forest): { x: number; z: number } {
  let x = goal.x - mover.x;
  let z = goal.z - mover.z;
  const length = Math.hypot(x, z) || 1;
  x /= length;
  z /= length;

  for (const o of forest.obstacles) {
    const dx = o.x - mover.x;
    const dz = o.z - mover.z;
    const distance = Math.hypot(dx, dz);
    const clearance = distance - o.radius - mover.species.radius;
    const look = Math.min(2.5, length);
    if (clearance > look || x * dx + z * dz <= 0) continue;
    // Which side the object is on decides which way to go around it.
    const side = x * dz - z * dx > 0 ? 1 : -1;
    const strength = 1.8 * (1 - Math.max(clearance, 0) / look);
    x += (dz / distance) * side * strength;
    z -= (dx / distance) * side * strength;
  }
  return { x, z };
}

export function think(brain: Brain, mover: Mover, forest: Forest, dt: number): Intent {
  if (mover.activity || mover.pending) return STAND;
  if (brain.pause > 0) {
    brain.pause -= dt;
    return STAND;
  }

  brain.goal ??= chooseGoal(brain, forest);
  const goal = brain.goal;
  brain.elapsed += dt;
  const distance = Math.hypot(goal.x - mover.x, goal.z - mover.z);

  const finish = () => {
    brain.goal = null;
    brain.elapsed = 0;
    brain.pause = 0.3 + brain.random() * 3.5;
  };

  if (brain.elapsed > 40) {
    finish();
    return STAND;
  }

  if (distance < 0.7) {
    finish();
    return { ...STAND, activity: goal.activity, look: goal.face };
  }

  // Eating on the way, wherever that is, means a player who stops to eat in the
  // open looks like any other deer. It carries on to its goal afterwards.
  if (brain.usesSpots && !goal.run && brain.random() < dt / GRAZE_EVERY) return { ...STAND, activity: 'graze' };

  return { ...steer(mover, goal, forest), run: goal.run && distance > 6 };
}
