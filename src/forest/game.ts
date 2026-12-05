// The whole forest simulation. No drawing code, so a game server can run it.
import { createBrain, think, type Brain } from './brain';
import { mushroomNear, type Point } from './hunger';
import { createForest, randomFrom, START, type Forest, type Spot } from './layout';
import { createMover, DEER, HUNTER, keepClear, moveBody, separate, STAND, type Intent, type Mover } from './mover';

export type Role = 'deer' | 'hunter';
export type Look = 'doe' | 'stag' | 'hunter';

export interface Actor {
  mover: Mover;
  look: Look;
  brain: Brain;
  /** True while a person is steering. Everything else is run by the computer. */
  controlled: boolean;
  /** Shot. It lies where it fell and takes no further part. */
  down: boolean;
}

export interface Game {
  forest: Forest;
  actors: Actor[];
  /** The character for each person, in the order their roles were given. */
  seats: Actor[];
}

export const NPC_DEER = 30;
/** Computer deer start at least this far from where the hunters appear. */
const HUNTER_CLEARANCE = 10;

export interface Setup {
  roles: Role[];
  /** Computer-controlled hunters that only patrol, for practice rounds. */
  npcHunters?: number;
  seed?: number;
}

export function createGame({ roles, npcHunters = 0, seed = 7 }: Setup): Game {
  const forest = createForest();
  const random = randomFrom(seed);

  const actor = (look: Look, x: number, z: number): Actor => {
    const mover = createMover(look === 'hunter' ? HUNTER : DEER, x, z, random() * Math.PI * 2);
    keepClear(mover, forest.obstacles);
    const brain = createBrain(randomFrom(1 + Math.floor(random() * 1e6)), look !== 'hunter');
    return { mover, look, brain, controlled: false, down: false };
  };

  const deerPlayers = roles.filter((role) => role === 'deer').length;
  const herd = Array.from({ length: NPC_DEER + deerPlayers }, (_, i) => {
    for (;;) {
      const angle = random() * Math.PI * 2;
      const radius = 5 + random() * 30;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (Math.hypot(x - START.x, z - START.z) >= HUNTER_CLEARANCE) return actor(i % 3 === 0 ? 'stag' : 'doe', x, z);
    }
  });

  // Players take random places in the herd, so nothing about the order or the
  // starting point separates them from the computer deer.
  const free = [...herd];
  let hunterCount = 0;
  // Hunters stand side by side around the start.
  const hunting = roles.filter((role) => role === 'hunter').length + npcHunters;
  const hunter = () => actor('hunter', START.x + (hunterCount++ - (hunting - 1) / 2) * 1.5, START.z);
  const hunters: Actor[] = [];
  const seats = roles.map((role) => {
    let chosen: Actor;
    if (role === 'deer') {
      chosen = free.splice(Math.floor(random() * free.length), 1)[0];
    } else {
      chosen = hunter();
      hunters.push(chosen);
    }
    chosen.controlled = true;
    return chosen;
  });
  for (let i = 0; i < npcHunters; i++) hunters.push(hunter());

  return { forest, actors: [...herd, ...hunters], seats };
}

/**
 * Advances everything by one tick. Controlled characters follow their entry in
 * `intents`, and stand still without one. The rest decide for themselves.
 */
export function stepGame(game: Game, intents: ReadonlyMap<Actor, Intent>, dt: number): void {
  const standing = game.actors.filter((a) => !a.down);
  for (const actor of standing) {
    const intent = actor.controlled ? (intents.get(actor) ?? STAND) : think(actor.brain, actor.mover, game.forest, dt);
    moveBody(actor.mover, intent, game.forest.obstacles, dt);
  }
  const movers = standing.map((a) => a.mover);
  separate(movers);
  for (const mover of movers) keepClear(mover, game.forest.obstacles);
}

/** The activity spot close enough to use, if any. The nearest edge wins. */
export function spotNear(forest: Forest, mover: { x: number; z: number }, margin = 1.2): Spot | undefined {
  const beyond = (spot: Spot) => Math.hypot(mover.x - spot.x, mover.z - spot.z) - spot.stand;
  return forest.spots.filter((spot) => beyond(spot) < margin).sort((a, b) => beyond(a) - beyond(b))[0];
}

/**
 * What the "use" key does where the deer is standing: eat a mushroom if one is
 * in reach, otherwise the same as a computer deer would.
 */
export function useSpot(forest: Forest, mover: Mover, mushrooms: readonly Point[] = []): Pick<Intent, 'activity' | 'look'> {
  const mushroom = mushrooms[mushroomNear(mushrooms, mover)];
  if (mushroom) return { activity: 'graze', look: mushroom };
  const spot = spotNear(forest, mover);
  return spot ? { activity: spot.activity, look: spot } : { activity: 'graze' };
}
