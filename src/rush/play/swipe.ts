import { h } from '../../party/dom';
import { rightWay, type Arrow } from '../games/swipe';
import { replay } from '../fx';
import { streak } from './streak';
import { pause, type Start } from './types';

/** How far a finger must travel to count as a swipe, in pixels. */
const FAR = 34;
const KEYS: Record<string, number> = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 };

export const startSwipe: Start<Arrow[]> = (root, arrows, done) => {
  const swiped: number[] = [];
  let stopped = false;
  let locked = false;
  let from: { x: number; y: number } | null = null;
  const run = streak();
  const shape = h('div', { class: 'arrow' });
  const card = h('div', { class: 'swipe-card' }, shape);
  const rule = h('p', { class: 'status' });
  const pad = h('div', { class: 'swipe-pad' }, card);

  function draw(): void {
    const arrow = arrows[swiped.length];
    card.className = `swipe-card ${arrow.flip ? 'flip' : ''}`;
    shape.style.rotate = `${arrow.dir * 90}deg`;
    rule.textContent = arrow.flip ? 'Red: go the opposite way!' : 'Swipe that way';
    replay(card, 'arrive');
  }

  function decide(way: number, at: { clientX: number; clientY: number }): void {
    if (stopped || locked) return;
    locked = true;
    const right = way === rightWay(arrows[swiped.length]);
    swiped.push(way);
    run.answer(right, at);
    card.classList.add(`gone-${way}`, right ? 'right' : 'wrong');
    void pause(right ? 130 : 320).then(() => {
      if (stopped) return;
      locked = false;
      if (swiped.length >= arrows.length) return done();
      draw();
    });
  }

  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    pad.setPointerCapture?.(event.pointerId);
    from = { x: event.clientX, y: event.clientY };
  });
  pad.addEventListener('pointermove', (event) => {
    if (!from) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (Math.hypot(dx, dy) < FAR) return;
    // Counted as soon as the finger has gone far enough, which feels quicker.
    from = null;
    decide(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0, event);
  });
  pad.addEventListener('pointerup', () => (from = null));
  pad.addEventListener('pointercancel', () => (from = null));

  // On a laptop the arrow keys do the same.
  const key = (event: KeyboardEvent) => {
    const way = KEYS[event.key];
    if (way === undefined || event.repeat) return;
    event.preventDefault();
    decide(way, { clientX: innerWidth / 2, clientY: innerHeight / 2 });
  };
  addEventListener('keydown', key);

  root.replaceChildren(rule, run.label, pad);
  draw();
  return {
    stop() {
      stopped = true;
      removeEventListener('keydown', key);
    },
    input: () => [...swiped],
  };
};
