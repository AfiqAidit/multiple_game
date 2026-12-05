import { CHOICES } from '../pets';
import { mostFor, numbers, seeded, streakScore, type Game } from './types';

/**
 * A face we draw ourselves, so it looks exactly the same on every phone. (Emoji
 * differ between iPhone, Android and Windows, which made some phones easier.)
 * Differences are always in shape, never only in colour, so that colour-blind
 * players are not at a disadvantage.
 */
export interface Face {
  brows: 'flat' | 'arched' | 'angry' | 'raised';
  eyes: 'open' | 'wink';
  /** Which way the pupils point: left, ahead or right. */
  look: -1 | 0 | 1;
  mouth: 'smile' | 'small' | 'grin' | 'flat' | 'round';
  cheeks: boolean;
}

export type Item =
  /** `skin` picks the face colour, the same for the whole grid. */
  | { kind: 'face'; skin: number; base: Face; odd: Face }
  /** `amount` is degrees for a tilt, or the size for a shrunken pet. */
  | { kind: 'pet'; pet: number; mirrored: boolean; change: 'turn' | 'tilt' | 'shrink'; amount: number };

export interface Grid {
  /** The grid is `size` by `size`. */
  size: number;
  /** Where the odd one out sits. */
  at: number;
  item: Item;
}

export const SKINS = 4;
const ROUNDS = 40;
const LARGEST = 6;

type FaceChange =
  | 'wink'
  | 'mouth-round'
  | 'mouth-flat'
  | 'mouth-grin'
  | 'mouth-small'
  | 'brows-angry'
  | 'brows-arched'
  | 'one-brow'
  | 'look'
  | 'cheeks';

type PetChange = ['turn' | 'tilt' | 'shrink', number];

interface Step {
  /** The grids before this one (counting from 0) use this step. */
  until: number;
  size: number;
  face: FaceChange[];
  pet: PetChange[];
}

/** Each step has a bigger grid and smaller differences than the one before. */
const STEPS: Step[] = [
  { until: 3, size: 3, face: ['wink', 'mouth-round', 'mouth-flat'], pet: [['tilt', 24], ['shrink', 0.74]] },
  { until: 7, size: 4, face: ['brows-angry', 'brows-arched', 'mouth-grin'], pet: [['turn', 1], ['tilt', 17]] },
  { until: 12, size: 5, face: ['look', 'cheeks', 'mouth-small'], pet: [['tilt', 12], ['shrink', 0.83]] },
  { until: Infinity, size: LARGEST, face: ['look', 'one-brow', 'cheeks', 'mouth-small'], pet: [['turn', 1], ['tilt', 10], ['shrink', 0.86]] },
];

function changed(face: Face, change: FaceChange, random: () => number): Face {
  switch (change) {
    case 'wink':
      return { ...face, eyes: 'wink' };
    case 'mouth-round':
      return { ...face, mouth: 'round' };
    case 'mouth-flat':
      return { ...face, mouth: 'flat' };
    case 'mouth-grin':
      return { ...face, mouth: face.mouth === 'grin' ? 'smile' : 'grin' };
    case 'mouth-small':
      return { ...face, mouth: 'small' };
    case 'brows-angry':
      return { ...face, brows: 'angry' };
    case 'brows-arched':
      return { ...face, brows: 'arched' };
    case 'one-brow':
      return { ...face, brows: 'raised' };
    case 'look':
      return { ...face, look: random() < 0.5 ? -1 : 1 };
    case 'cheeks':
      return { ...face, cheeks: !face.cheeks };
  }
}

/** Input: the square tapped in each grid, in order. */
export const odd: Game<Grid[], number[]> = {
  id: 'odd',
  title: 'Odd One Out',
  how: 'One is slightly different. Tap it! Wrong costs a point; 5 in a row earns a bonus.',
  seconds: 30,
  par: 12,
  max: mostFor(ROUNDS),
  make(seed) {
    const random = seeded(seed);
    const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];
    let before = '';
    return Array.from({ length: ROUNDS }, (_, i): Grid => {
      const step = STEPS.find((s) => i < s.until)!;
      const at = Math.floor(random() * step.size * step.size);
      // Faces a little more often than pets, and never the same kind of change twice running.
      if (random() < 0.6) {
        const change = pick(step.face.filter((c) => c !== before));
        before = change;
        const base: Face = {
          brows: 'flat',
          eyes: 'open',
          look: 0,
          mouth: change === 'mouth-grin' && random() < 0.5 ? 'grin' : 'smile',
          cheeks: random() < 0.5,
        };
        return { size: step.size, at, item: { kind: 'face', skin: Math.floor(random() * SKINS), base, odd: changed(base, change, random) } };
      }
      const [change, much] = pick(step.pet.filter(([c]) => c !== before));
      before = change;
      const amount = change === 'tilt' && random() < 0.5 ? -much : much;
      return { size: step.size, at, item: { kind: 'pet', pet: pick(CHOICES), mirrored: random() < 0.5, change, amount } };
    });
  },
  clean: (raw) => numbers(raw, ROUNDS, LARGEST * LARGEST - 1),
  score: (grids, taps) => streakScore(taps.map((cell, i) => cell === grids[i].at)),
};
