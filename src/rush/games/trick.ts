// Trick Button, the special round. Players are told two rules, then get five steps.
// Each step is a line of text, sometimes with a picture, and the player presses, does
// not press, presses twice or holds. The rules never come back, so remembering them
// is the game.
//
// The phone sends only what the player did in each step. The room works out the
// right answer for every step from the same seed, so nobody can claim a score.
import { MASCOTS } from '../pets';
import { mostFor, numbers, seeded, shuffled, streakScore, type Game } from './types';

/** What a player did in one step. `WRONG` is anything that cannot be right, such as pressing early. */
export const NOTHING = 0;
export const ONCE = 1;
export const TWICE = 2;
export const HOLD = 3;
export const WRONG = 4;
export type Act = 0 | 1 | 2 | 3 | 4;

/** Pictures we draw ourselves, so they look the same on every phone. */
export type Shape = 'apple' | 'pear' | 'star' | 'hourglass' | 'turn';
export type Icon = { shape: Shape } | { pet: number };

export type RuleId = 'apple' | 'pear' | 'star' | 'hourglass' | 'turn' | 'shake' | 'red' | 'team';

export interface Rule {
  id: RuleId;
  /** When it applies, such as "If you see". */
  when: string;
  /** What to do. */
  then: string;
}

/** The rules a match can be told. Two of them are drawn each time. */
export const RULES: Record<RuleId, Rule> = {
  apple: { id: 'apple', when: 'If you see', then: 'PRESS' },
  pear: { id: 'pear', when: 'If you see', then: 'DON’T PRESS' },
  star: { id: 'star', when: 'If you see', then: 'PRESS TWICE' },
  hourglass: { id: 'hourglass', when: 'If you see', then: 'HOLD' },
  turn: { id: 'turn', when: 'If you see', then: 'Do the OPPOSITE' },
  shake: { id: 'shake', when: 'If the button shakes', then: 'DO NOTHING' },
  red: { id: 'red', when: 'If the button is red', then: 'DON’T PRESS' },
  team: { id: 'team', when: 'If you see your own team’s pet', then: 'PRESS' },
};
export const RULE_IDS = Object.keys(RULES) as RuleId[];

/** The picture a rule is about, or null when it is the button or the player's own pet. */
export function ruleShape(id: RuleId): Shape | null {
  return id === 'apple' || id === 'pear' || id === 'star' || id === 'hourglass' || id === 'turn' ? id : null;
}

export type TrickId =
  | 'plain'
  | 'words-twice'
  | 'words-hold'
  | 'countdown'
  | 'icon-wins'
  | 'words-only'
  | 'wrong-icon'
  | 'double'
  | 'reverse'
  | 'shake'
  | 'hold'
  | 'team'
  | 'red';

export interface Step {
  trick: TrickId;
  /** The line of text. */
  line: string;
  icon: Icon | null;
  /** The button shakes. */
  shake: boolean;
  /** The button is red. */
  red: boolean;
  /** Seconds before it is time to press. Pressing sooner is wrong. */
  stall: number;
}

export interface Puzzle {
  /** The two rules the players are told, in the order shown. */
  rules: Rule[];
  steps: Step[];
}

export const STEPS = 5;
/** Seconds the rules are shown, and seconds for each step. */
export const REMEMBER = 6;
export const STEP_SECONDS = 4;
/** In the fake countdown, when "PRESS NOW" appears. */
export const STALL = 2.4;
/** A press this long, in milliseconds, is a hold. */
export const HOLD_MS = 1200;

/** What the words alone ask for. */
const WORDS: Record<string, Act> = {
  'PRESS!': ONCE,
  'PRESS NOW': ONCE,
  'Press once': ONCE,
  'DO NOT PRESS': NOTHING,
  'PRESS TWICE': TWICE,
  'HOLD the button': HOLD,
  'Look!': NOTHING,
};

/** Whether a rule applies to what a step shows. */
export function fires(id: RuleId, step: Step): boolean {
  if (id === 'shake') return step.shake;
  if (id === 'red') return step.red;
  if (id === 'team') return step.icon !== null && 'pet' in step.icon;
  return step.icon !== null && 'shape' in step.icon && step.icon.shape === id;
}

/** The one right thing to do in a step, for a player in `team`. */
export function decide(step: Step, rules: Rule[], team: number): Act {
  const words = WORDS[step.line] ?? NOTHING;
  const rule = rules.find((r) => fires(r.id, step));
  if (!rule) return words;
  switch (rule.id) {
    case 'apple':
      return ONCE;
    case 'star':
      return TWICE;
    case 'hourglass':
      return HOLD;
    case 'turn':
      return words === NOTHING ? ONCE : NOTHING;
    case 'team':
      return step.icon && 'pet' in step.icon && step.icon.pet === MASCOTS[team] ? ONCE : NOTHING;
    default:
      return NOTHING;
  }
}

const bare = { icon: null, shake: false, red: false, stall: 0 };

interface Trick {
  /** The rule that has to be told for this trick to work, if any. */
  rule: RuleId | null;
  make(random: () => number, teams: number): Omit<Step, 'trick'>;
}

/** The pool. A match uses five. Every trick has exactly one right answer. */
export const TRICKS: Record<TrickId, Trick> = {
  plain: { rule: null, make: () => ({ ...bare, line: 'PRESS!' }) },
  'words-twice': { rule: null, make: () => ({ ...bare, line: 'PRESS TWICE' }) },
  'words-hold': { rule: null, make: () => ({ ...bare, line: 'HOLD the button' }) },
  // "3, 2, 1" stops, and only then is it time to press.
  countdown: { rule: null, make: () => ({ ...bare, line: 'PRESS NOW', stall: STALL }) },
  'icon-wins': { rule: 'apple', make: () => ({ ...bare, line: 'DO NOT PRESS', icon: { shape: 'apple' } }) },
  'words-only': { rule: 'apple', make: () => ({ ...bare, line: 'DO NOT PRESS' }) },
  'wrong-icon': { rule: 'pear', make: () => ({ ...bare, line: 'PRESS!', icon: { shape: 'pear' } }) },
  double: { rule: 'star', make: () => ({ ...bare, line: 'Press once', icon: { shape: 'star' } }) },
  reverse: {
    rule: 'turn',
    make: (random) => ({ ...bare, line: random() < 0.5 ? 'PRESS!' : 'DO NOT PRESS', icon: { shape: 'turn' } }),
  },
  shake: { rule: 'shake', make: () => ({ ...bare, line: 'PRESS!', shake: true }) },
  hold: { rule: 'hourglass', make: () => ({ ...bare, line: 'PRESS!', icon: { shape: 'hourglass' } }) },
  // Whose pet is shown is chosen from the teams that are playing.
  team: { rule: 'team', make: (random, teams) => ({ ...bare, line: 'Look!', icon: { pet: MASCOTS[Math.floor(random() * teams)] } }) },
  red: { rule: 'red', make: () => ({ ...bare, line: 'PRESS!', red: true }) },
};
export const TRICK_IDS = Object.keys(TRICKS) as TrickId[];

const ruleOf = (id: TrickId) => TRICKS[id].rule;

export function make(seed: number, teams = 2): Puzzle {
  const random = seeded(seed);
  const told = shuffled(RULE_IDS, random).slice(0, 2);
  // Each rule is tested at least once, and the first step is always the easy one.
  const tested = told.map((rule) => {
    const options = TRICK_IDS.filter((id) => ruleOf(id) === rule);
    return options[Math.floor(random() * options.length)];
  });
  const others = shuffled(
    TRICK_IDS.filter((id) => id !== 'plain' && !tested.includes(id) && (ruleOf(id) === null || told.includes(ruleOf(id)!))),
    random,
  ).slice(0, STEPS - 1 - tested.length);
  const order: TrickId[] = ['plain', ...shuffled([...tested, ...others], random)];
  return {
    rules: told.map((id) => RULES[id]),
    steps: order.map((trick) => ({ trick, ...TRICKS[trick].make(random, teams) })),
  };
}

/** Input: what the player did in each step, in order. */
export const trick: Game<Puzzle, number[]> = {
  id: 'trick',
  title: 'Trick Button',
  how: 'Special round: read every line carefully!',
  seconds: REMEMBER + STEPS * STEP_SECONDS + 1,
  // Four right and one wrong is a good result; a perfect run is far better.
  par: 4,
  max: mostFor(STEPS),
  special: { multiplier: 2, cap: 400, perfect: 100, intro: 4 },
  make,
  clean: (raw) => numbers(raw, STEPS, WRONG),
  score: (puzzle, acts, team = 0) => streakScore(acts.map((act, i) => act === decide(puzzle.steps[i], puzzle.rules, team))),
};
