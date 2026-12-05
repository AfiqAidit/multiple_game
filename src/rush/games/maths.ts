import { mostFor, numbers, seeded, shuffled, streakScore, type Game } from './types';

export interface Sum {
  text: string;
  options: number[];
  /** Index in `options` of the right answer. */
  answer: number;
}

const QUESTIONS = 40;

function sum(random: () => number, step: number): Sum {
  const pick = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));
  let text: string;
  let answer: number;
  const kind = step === 0 ? pick(0, 1) : pick(0, 2);
  if (kind === 0) {
    const a = pick(3, 15 + step * 20);
    const b = pick(2, 12 + step * 20);
    text = `${a} + ${b}`;
    answer = a + b;
  } else if (kind === 1) {
    const a = pick(10, 25 + step * 30);
    const b = pick(2, Math.min(a - 1, 9 + step * 10));
    text = `${a} − ${b}`;
    answer = a - b;
  } else {
    const a = pick(2, 6 + step * 3);
    const b = pick(2, 9);
    text = `${a} × ${b}`;
    answer = a * b;
  }
  // Wrong answers that are close enough to need a second look. Picked from a fixed
  // list of nearby numbers, so there is always enough to choose from.
  const offsets = shuffled(
    Array.from({ length: 21 }, (_, i) => i - 10).filter((o) => o !== 0 && answer + o >= 0),
    random,
  ).slice(0, 3);
  const near = offsets.map((o) => answer + o);
  const options = shuffled([answer, ...near], random);
  return { text, options, answer: options.indexOf(answer) };
}

/** Input: the option chosen for each question, in order. */
export const maths: Game<Sum[], number[]> = {
  id: 'maths',
  title: 'Quick Maths',
  how: 'Pick the right answer. Wrong costs a point; 5 right in a row earns a bonus!',
  seconds: 30,
  par: 17,
  max: mostFor(QUESTIONS),
  make(seed) {
    const random = seeded(seed);
    return Array.from({ length: QUESTIONS }, (_, i) => sum(random, Math.min(2, Math.floor(i / 10))));
  },
  clean: (raw) => numbers(raw, QUESTIONS, 3),
  score: (questions, chosen) => streakScore(chosen.map((option, i) => option === questions[i].answer)),
};
