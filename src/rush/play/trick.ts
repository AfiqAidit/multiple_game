// Trick Button on a phone: the rules are shown once, then five steps. The phone only
// records what the player did in each step; the room works out what was right.
import { h } from '../../party/dom';
import { trickIcon } from '../art';
import { buzz, replay } from '../fx';
import {
  decide,
  HOLD,
  HOLD_MS,
  NOTHING,
  ONCE,
  REMEMBER,
  ruleShape,
  STALL,
  STEP_SECONDS,
  STEPS,
  TWICE,
  WRONG,
  type Act,
  type Puzzle,
  type Rule,
} from '../games/trick';
import { MASCOTS } from '../pets';
import type { Start } from './types';

/** What a rule is about: a picture, the button, or the player's own team pet. */
function ruleSign(rule: Rule, team: number): HTMLElement {
  if (rule.id === 'shake') return h('span', { class: 'mini-button shake' }, 'PRESS');
  if (rule.id === 'red') return h('span', { class: 'mini-button red' }, 'PRESS');
  const picture = rule.id === 'team' ? trickIcon({ pet: MASCOTS[team] }) : trickIcon({ shape: ruleShape(rule.id)! });
  return h('span', { class: 'rule-icon' }, picture);
}

export const startTrick: Start<Puzzle> = (root, puzzle, done, team = 0) => {
  const acts: Act[] = [];
  let stopped = false;
  /** Ends the step being played: keeps what the player did, and lets go of the keys. */
  let finishStep: ((keep: boolean) => void) | null = null;
  const timers = new Set<number>();
  const after = (ms: number, then: () => void) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!stopped) then();
    }, ms);
    timers.add(id);
  };

  const dots = h('div', { class: 'trick-dots' }, ...Array.from({ length: STEPS }, () => h('i', {})));
  const clock = (seconds: number) => h('div', { class: 'trick-clock', style: `--seconds:${seconds}s` }, h('i', {}));

  function remember(): void {
    root.replaceChildren(
      h(
        'div',
        { class: 'trick-rules' },
        h('h2', { class: 'shout' }, 'Remember!'),
        ...puzzle.rules.map((rule) =>
          h('div', { class: 'trick-rule' }, h('span', { class: 'when' }, rule.when), ruleSign(rule, team), h('b', { class: 'then' }, rule.then)),
        ),
        h('p', { class: 'note' }, 'You will not see these again.'),
        clock(REMEMBER),
      ),
    );
    after(REMEMBER * 1000, () => step(0));
  }

  function step(i: number): void {
    const now = puzzle.steps[i];
    let taps = 0;
    let early = false;
    let held = false;
    let down: number | null = null;
    let holding = 0;
    const begun = performance.now();

    const line = h('p', { class: 'trick-line' }, now.stall ? '3' : now.line);
    const picture = now.icon ? h('div', { class: 'trick-icon' }, trickIcon(now.icon)) : h('div', { class: 'trick-icon empty' });
    const button = h(
      'button',
      { class: `trick-button ${now.red ? 'red' : ''} ${now.shake ? 'shake' : ''} ${now.stall ? 'stalled' : ''}`, type: 'button', 'aria-label': 'Press' },
      h('span', {}, 'PRESS'),
    );

    const press = () => {
      if (stopped || down !== null) return;
      down = performance.now();
      if ((down - begun) / 1000 < now.stall) early = true;
      button.classList.add('down');
      holding = window.setTimeout(() => {
        held = true;
        button.classList.add('held');
        buzz([30, 30, 30]);
      }, HOLD_MS);
    };
    const release = () => {
      if (down === null) return;
      down = null;
      clearTimeout(holding);
      button.classList.remove('down');
      if (!held) taps++;
      buzz(15);
    };
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      try {
        // Keeps the release coming to this button even if the finger slides off.
        button.setPointerCapture(event.pointerId);
      } catch {
        // Not every browser or input allows it.
      }
      press();
    });
    for (const end of ['pointerup', 'pointercancel']) button.addEventListener(end, release);

    // On a laptop the space bar does the same.
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) press();
    };
    const keyup = (event: KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'Enter') release();
    };
    addEventListener('keydown', keydown);
    addEventListener('keyup', keyup);

    // The fake countdown: 3, 2, 1, and only then is it time.
    if (now.stall) {
      [0.8, 1.6].forEach((at, n) => after(at * 1000, () => (line.textContent = String(2 - n))));
      after(STALL * 1000, () => {
        line.textContent = now.line;
        button.classList.remove('stalled');
        replay(line, 'arrive');
        buzz(40);
      });
    }

    const stage = h('div', { class: 'trick-step' }, line, picture, button, clock(STEP_SECONDS));
    root.replaceChildren(dots, stage);
    replay(stage, 'arrive');

    finishStep = (keep) => {
      finishStep = null;
      removeEventListener('keydown', keydown);
      removeEventListener('keyup', keyup);
      clearTimeout(holding);
      if (!keep) return;
      if (down !== null && !held) taps++;
      const act: Act = early ? WRONG : held ? (taps === 0 ? HOLD : WRONG) : taps === 0 ? NOTHING : taps === 1 ? ONCE : taps === 2 ? TWICE : WRONG;
      acts.push(act);
      dots.children[i].className = act === decide(now, puzzle.rules, team) ? 'right' : 'wrong';
    };
    after(STEP_SECONDS * 1000, () => {
      finishStep?.(true);
      if (i + 1 < STEPS) step(i + 1);
      else done();
    });
  }

  remember();
  return {
    stop() {
      stopped = true;
      for (const id of timers) clearTimeout(id);
      timers.clear();
      // A step that was still going is not counted.
      finishStep?.(false);
    },
    input: () => [...acts],
  };
};
