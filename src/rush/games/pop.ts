import { CHOICES } from '../pets';
import { mostFor, numbers, seeded, streakScore, type Game } from './types';

export interface Pop {
  /** Milliseconds into the game when it appears, and how long it stays. */
  at: number;
  stay: number;
  /** Which of the nine holes, counting along the rows. */
  hole: number;
  /** The pet that pops up, or null for a bomb. */
  pet: number | null;
}

export const HOLES = 9;
export const BOMB_COST = 2;
const SECONDS = 20;
const MOST = mostFor(40);
/** The most taps a result may list. */
const LISTED = 80;

/** Input: which pop-ups were tapped, by their place in the list. */
export const pop: Game<Pop[], number[]> = {
  id: 'pop',
  title: 'Pet Pop',
  how: 'Tap the pets, not the bombs! 5 pets in a row earns a bonus.',
  seconds: SECONDS,
  par: 21,
  max: MOST,
  make(seed) {
    const random = seeded(seed);
    const pops: Pop[] = [];
    /** When each hole is empty again. */
    const free: number[] = Array(HOLES).fill(0);
    let at = 500;
    while (at < SECONDS * 1000 - 700 && pops.length < LISTED) {
      // It gets quicker as it goes.
      const along = at / (SECONDS * 1000);
      const stay = Math.round(1200 - 450 * along);
      const open = free.flatMap((until, hole) => (until <= at ? [hole] : []));
      if (open.length > 0) {
        const hole = open[Math.floor(random() * open.length)];
        const bomb = random() < 0.22;
        const pet = bomb ? null : CHOICES[Math.floor(random() * CHOICES.length)];
        pops.push({ at: Math.round(at), stay, hole, pet });
        free[hole] = at + stay + 150;
      }
      at += 600 - 250 * along + random() * 180;
    }
    return pops;
  },
  clean: (raw) => numbers(raw, LISTED, LISTED - 1),
  /** A point for each pet; a bomb costs two. Tapping one twice counts once. */
  score(pops, tapped) {
    // In the order they were tapped, so a run of pets can earn the bonus.
    const hits = [...new Set(tapped)].filter((i) => i < pops.length).map((i) => pops[i].pet !== null);
    return Math.min(MOST, streakScore(hits, BOMB_COST));
  },
};
