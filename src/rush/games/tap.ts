import { numbers, type Game } from './types';

const SECONDS = 15;
/** Taps a second that a thumb can really manage. More is not believed. */
export const MOST_PER_SECOND = 10;

/** Input: how many taps landed in each second. */
export const tap: Game<null, number[]> = {
  id: 'tap',
  title: 'Tap Rush',
  how: 'Tap the button as fast as you can!',
  seconds: SECONDS,
  par: 80,
  max: SECONDS * MOST_PER_SECOND,
  make: () => null,
  clean: (raw) => numbers(raw, SECONDS, 60),
  score: (_, perSecond) => perSecond.reduce((sum, n) => sum + Math.min(n, MOST_PER_SECOND), 0),
};
