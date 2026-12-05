// Hunger: every deer player's bar drains all the time, and mushrooms refill it. A
// deer whose bar empties dies. Computer deer never eat them, but still pretend
// to graze and drink, so a player who stops to eat looks like any other deer.
import type { Forest } from './layout';

/** Seconds a round lasts. Deer win by lasting this long. */
export const ROUND_SECONDS = 300;

/** How fast a full bar empties, as a share of the bar each second: slow, normal, fast. */
export const HUNGER_RATES = [0.008, 0.011, 0.015] as const;
export const DEFAULT_HUNGER = 1;
export type HungerSetting = 0 | 1 | 2;
export const HUNGER_NAMES = ['Slow', 'Normal', 'Fast'] as const;

/** How much of the bar one mushroom fills. */
export const MEAL = 0.3;
/**
 * Seconds a deer must stay still beside a mushroom before it is eaten: just long
 * enough to turn and lower its head. The mushroom is gone as soon as it has.
 */
export const EAT_SECONDS = 0.5;
/** How close to a mushroom a deer must be, in metres. */
export const EAT_REACH = 1.6;
/** The fewest mushrooms in the forest at once. With more deer players there is one for each. */
export const MUSHROOMS_AT_ONCE = 8;
/** Places always left bare, so a new mushroom has somewhere to grow. */
const SPARE_PLACES = 4;
/** How long a spot stays bare, and how long when fewer than half the mushrooms are left. */
export const REGROW_SECONDS = 20;
export const REGROW_SOON = 12;

/** How many mushrooms grow at once: one for each deer player, but never fewer than the minimum. */
export const mushroomCount = (deerPlayers: number, places: number): number =>
  Math.max(0, Math.min(Math.max(MUSHROOMS_AT_ONCE, deerPlayers), places - SPARE_PLACES));

/** At or below this share the bar turns orange, and at or below the next it turns red and blinks. */
export const LOW = 0.3;
export const CRITICAL = 0.15;

export type HungerLevel = 'fine' | 'low' | 'critical';

export const hungerLevel = (hunger: number): HungerLevel =>
  hunger <= CRITICAL ? 'critical' : hunger <= LOW ? 'low' : 'fine';

export const drain = (hunger: number, seconds: number, setting: number = DEFAULT_HUNGER): number =>
  Math.max(0, hunger - HUNGER_RATES[Math.max(0, Math.min(setting, 2))] * seconds);

export const feed = (hunger: number): number => Math.min(1, hunger + MEAL);

export interface Point {
  x: number;
  z: number;
}

/** The index of the mushroom within reach of this point, or -1. The nearest wins. */
export function mushroomNear(mushrooms: readonly Point[], at: Point, reach = EAT_REACH): number {
  let best = -1;
  let nearest = reach;
  mushrooms.forEach((m, i) => {
    const distance = Math.hypot(m.x - at.x, m.z - at.z);
    if (distance <= nearest) {
      nearest = distance;
      best = i;
    }
  });
  return best;
}

/**
 * Which of the map's mushroom places have one growing now, and the bare places
 * waiting to grow a new one elsewhere.
 */
export interface Garden {
  /** How many mushrooms should be growing. */
  target: number;
  /** Indexes into the forest's mushroom places. */
  growing: number[];
  waiting: { left: number; avoid: number }[];
}

export function plantGarden(forest: Forest, random: () => number, deerPlayers = 0): Garden {
  const free = forest.mushrooms.map((_, i) => i);
  const target = mushroomCount(deerPlayers, free.length);
  const growing: number[] = [];
  while (growing.length < target && free.length > 0) {
    growing.push(free.splice(Math.floor(random() * free.length), 1)[0]);
  }
  return { target, growing, waiting: [] };
}

/** The places of the mushrooms that are growing, for sending to players. */
export const mushroomsOf = (forest: Forest, garden: Garden): Point[] =>
  garden.growing.map((i) => forest.mushrooms[i]);

/**
 * Removes a mushroom that was eaten. A new one grows elsewhere after a while,
 * sooner if the forest is running short.
 */
export function eat(garden: Garden, index: number): void {
  const at = garden.growing.indexOf(index);
  if (at < 0) return;
  garden.growing.splice(at, 1);
  const short = garden.growing.length < garden.target / 2;
  garden.waiting.push({ left: short ? REGROW_SOON : REGROW_SECONDS, avoid: index });
}

/** Lets time pass: places that have waited long enough grow a mushroom, in a different place. */
export function grow(garden: Garden, forest: Forest, seconds: number, random: () => number): void {
  for (const wait of [...garden.waiting]) {
    wait.left -= seconds;
    if (wait.left > 0) continue;
    garden.waiting.splice(garden.waiting.indexOf(wait), 1);
    const open = forest.mushrooms.map((_, i) => i).filter((i) => !garden.growing.includes(i));
    const better = open.filter((i) => i !== wait.avoid);
    const choices = better.length > 0 ? better : open;
    if (choices.length > 0) garden.growing.push(choices[Math.floor(random() * choices.length)]);
  }
}
