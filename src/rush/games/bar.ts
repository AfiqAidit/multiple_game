import { numbers, seeded, STREAK, type Game } from './types';

export interface Attempt {
  /** Sweeps a second, there and back counting as two. */
  speed: number;
  phase: number;
  /** The middle of the green zone, from 0 to 1. */
  center: number;
  /** Half the width of the green zone. */
  width: number;
}

/** Hearts: a miss costs one, and the game ends when they are gone. */
export const LIVES = 5;
/** Longest a single try can take, in milliseconds. Running out counts as a miss. */
export const LONGEST_MS = 6000;
/** The wait between tries. */
export const PAUSE_MS = 600;
/** Tries prepared; far more than anyone can fit into the time. */
export const ATTEMPTS = 40;
/** A hit is worth this, plus up to as much again for being near the middle. */
export const HIT = 10;
/** Extra for every 5 hits in a row. */
export const BAR_BONUS = 20;
const SECONDS = 30;
const MOST = 600;
/** Tries are only believed while they fit into the game, with a little to spare. */
const BUDGET_MS = (SECONDS + 3) * 1000;

/** Where the bar is, from 0 to 1, this many milliseconds into a try. */
export function position(attempt: Attempt, ms: number): number {
  const x = (((ms / 1000) * attempt.speed + attempt.phase) % 2 + 2) % 2;
  return x <= 1 ? x : 2 - x;
}

/** Points for stopping this try's bar after `ms`, or null for a miss. */
export function judge(attempt: Attempt, ms: number): number | null {
  if (ms >= LONGEST_MS) return null;
  const off = Math.abs(position(attempt, ms) - attempt.center);
  return off > attempt.width ? null : HIT + Math.round((1 - off / attempt.width) * HIT);
}

/** Input: how many milliseconds into each try the player stopped the bar. */
export const bar: Game<Attempt[], number[]> = {
  id: 'bar',
  title: 'Stop the Bar',
  how: 'Stop the bar in the green. A miss costs a heart, and you have 5.',
  seconds: SECONDS,
  par: 100,
  max: MOST,
  make(seed) {
    const random = seeded(seed);
    return Array.from({ length: ATTEMPTS }, (_, i) => {
      // Each try is a little faster and tighter, until it is as hard as it gets.
      const harder = Math.min(i, 12);
      return {
        speed: 0.65 + harder * 0.08 + random() * 0.15,
        phase: random() * 2,
        center: 0.2 + random() * 0.6,
        width: 0.15 - harder * 0.0075,
      };
    });
  },
  clean: (raw) => numbers(raw, ATTEMPTS, LONGEST_MS),
  score(attempts, stops) {
    let points = 0;
    let lives = LIVES;
    let row = 0;
    let spent = 0;
    for (let i = 0; i < stops.length && lives > 0; i++) {
      spent += stops[i];
      if (spent > BUDGET_MS) break;
      spent += PAUSE_MS;
      const got = judge(attempts[i], stops[i]);
      if (got === null) {
        lives--;
        row = 0;
        continue;
      }
      points += got;
      row++;
      if (row % STREAK === 0) points += BAR_BONUS;
    }
    return Math.min(MOST, points);
  },
};
