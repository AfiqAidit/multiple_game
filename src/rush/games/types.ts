// A mini-game is pure: the same code builds the puzzle on the phone and re-scores
// what the player did on the server, so nobody can simply claim a score.
export type GameId = 'tap' | 'memory' | 'maths' | 'odd' | 'bar' | 'pop' | 'swipe' | 'balloon' | 'trick';

/** A special round pays more than a normal one. */
export interface Special {
  /** Round points are multiplied by this. */
  multiplier: number;
  /** The most a player can earn in this round. */
  cap: number;
  /** Extra points for a perfect run, one that scores the game's `max`. */
  perfect: number;
  /** Seconds of introduction. */
  intro: number;
}

export interface Game<P, I> {
  id: GameId;
  title: string;
  /** One line telling players what to do. */
  how: string;
  /** Seconds the players have. */
  seconds: number;
  /** A good, ordinary result: it counts as 100 points for the team. */
  par: number;
  /** The most a person can score. Anything above this is not believed. */
  max: number;
  /** Set only for the special round, which is never part of the normal rotation. */
  special?: Special;
  /**
   * Builds the puzzle. The same seed always gives the same puzzle. `teams` is how
   * many teams the match has, for the few games that care.
   */
  make(seed: number, teams?: number): P;
  /** Checks what a browser sent. Null if it is not in the right shape. */
  clean(raw: unknown): I | null;
  /** What the player's actions are worth. Never more than `max`. `team` is the player's own. */
  score(puzzle: P, input: I, team?: number): number;
}

/** Right answers in a row that earn a bonus, and what the bonus adds to the count. */
export const STREAK = 5;
export const STREAK_BONUS = 2;

/**
 * Scores answers in the order given: +1 for right, minus `cost` for wrong, and a
 * bonus for every 5 right in a row. Never below zero.
 */
export function streakScore(answers: boolean[], cost = 1): number {
  let points = 0;
  let row = 0;
  for (const right of answers) {
    if (!right) {
      points -= cost;
      row = 0;
      continue;
    }
    points++;
    row++;
    if (row % STREAK === 0) points += STREAK_BONUS;
  }
  return Math.max(0, points);
}

/** The most `streakScore` can give for this many answers. */
export const mostFor = (answers: number) => answers + Math.floor(answers / STREAK) * STREAK_BONUS;

/** A small, fast random number generator that gives the same numbers for a seed. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A list of whole numbers from 0 to `most`, at most `length` long. Null if not. */
export function numbers(raw: unknown, length: number, most: number): number[] | null {
  if (!Array.isArray(raw) || raw.length > length) return null;
  for (const value of raw) {
    if (!Number.isInteger(value) || value < 0 || value > most) return null;
  }
  return raw as number[];
}

export function shuffled<T>(items: T[], random: () => number): T[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
