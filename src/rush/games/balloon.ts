import { numbers, seeded, type Game } from './types';

export const BALLOONS = 8;
export const MOST_PUMPS = 40;
/** Every balloon survives at least this many pumps less one, and none more than the top. */
const FIRST_POP = 4;
const LAST_POP = 30;
const MOST = 200;

/**
 * Push your luck. The puzzle is the pump on which each balloon bursts. Input: how
 * many pumps each balloon had when it was banked, or when it burst.
 */
export const balloon: Game<number[], number[]> = {
  id: 'balloon',
  title: 'Pump It',
  how: 'Every pump is a point. Bank them before the balloon bursts!',
  seconds: 30,
  par: 55,
  max: MOST,
  make(seed) {
    const random = seeded(seed);
    return Array.from({ length: BALLOONS }, () => FIRST_POP + Math.floor(random() * (LAST_POP - FIRST_POP + 1)));
  },
  clean: (raw) => numbers(raw, BALLOONS, MOST_PUMPS),
  /** A burst balloon is worth nothing; a banked one, its pumps. */
  score(bursts, pumps) {
    const points = pumps.reduce((sum, n, i) => sum + (n < bursts[i] ? n : 0), 0);
    return Math.min(MOST, points);
  },
};
