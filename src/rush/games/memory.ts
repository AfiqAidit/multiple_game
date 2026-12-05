import { numbers, seeded, type Game } from './types';

export const PADS = 4;
/** Length of the first pattern. Each one completed makes the next one longer. */
export const FIRST = 2;
export const LONGEST = 16;

/** Input: every pad tapped, in order. A mistake replays the same pattern. */
export const memory: Game<number[], number[]> = {
  id: 'memory',
  title: 'Memory',
  how: 'Watch the colours, then tap them back in the same order.',
  seconds: 30,
  par: 7,
  max: LONGEST,
  make(seed) {
    const random = seeded(seed);
    return Array.from({ length: LONGEST }, () => Math.floor(random() * PADS));
  },
  clean: (raw) => numbers(raw, 200, PADS - 1),
  /** The longest pattern the player repeated correctly. */
  score(pattern, taps) {
    let length = FIRST;
    let at = 0;
    let best = 0;
    for (const pad of taps) {
      if (pad !== pattern[at]) {
        at = 0;
        continue;
      }
      at++;
      if (at === length) {
        best = length;
        if (length === LONGEST) break;
        length++;
        at = 0;
      }
    }
    return best;
  },
};
