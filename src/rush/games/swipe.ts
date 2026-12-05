import { mostFor, numbers, seeded, streakScore, type Game } from './types';

export interface Arrow {
  /** 0 up, 1 right, 2 down, 3 left. */
  dir: number;
  /** A red arrow: swipe the opposite way. */
  flip: boolean;
}

const ARROWS = 60;
/** Arrows at the start that are never red, to find your feet. */
const GENTLE = 4;

export const rightWay = (arrow: Arrow) => (arrow.flip ? (arrow.dir + 2) % 4 : arrow.dir);

/** Input: the way swiped for each arrow, in order. */
export const swipe: Game<Arrow[], number[]> = {
  id: 'swipe',
  title: 'Swipe Dash',
  how: 'Swipe the way the arrow points, or the opposite way if it is red. 5 in a row earns a bonus!',
  seconds: 20,
  par: 19,
  max: mostFor(ARROWS),
  make(seed) {
    const random = seeded(seed);
    return Array.from({ length: ARROWS }, (_, i) => ({ dir: Math.floor(random() * 4), flip: random() < 0.3 && i >= GENTLE }));
  },
  clean: (raw) => numbers(raw, ARROWS, 3),
  score: (arrows, swiped) => streakScore(swiped.map((way, i) => way === rightWay(arrows[i]))),
};
