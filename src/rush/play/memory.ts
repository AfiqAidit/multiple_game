import { h } from '../../party/dom';
import { buzz, floatText } from '../fx';
import { FIRST, LONGEST, PADS } from '../games/memory';
import { pause, type Start } from './types';

const COLOURS = ['#ff5d6c', '#ffc857', '#4ade80', '#4aa8ff'];

export const startMemory: Start<number[]> = (root, pattern, done) => {
  const taps: number[] = [];
  let length = FIRST;
  let at = 0;
  let listening = false;
  let stopped = false;
  const status = h('p', { class: 'status' });
  const pads = Array.from({ length: PADS }, (_, i) =>
    h('button', { class: 'pad', type: 'button', style: `--pad:${COLOURS[i]}`, 'aria-label': `Pad ${i + 1}` }),
  );
  const flash = async (pad: number, ms: number) => {
    pads[pad].classList.add('lit');
    await pause(ms);
    pads[pad].classList.remove('lit');
  };

  /** Shows the pattern, then waits for the player to repeat it. */
  async function show(): Promise<void> {
    listening = false;
    at = 0;
    status.textContent = `Pattern of ${length}. Watch…`;
    await pause(600);
    for (let i = 0; i < length; i++) {
      if (stopped) return;
      await flash(pattern[i], 380);
      await pause(160);
    }
    if (stopped) return;
    listening = true;
    status.textContent = 'Your turn!';
  }

  pads.forEach((pad, i) =>
    pad.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (!listening || stopped) return;
      taps.push(i);
      void flash(i, 140);
      if (i !== pattern[at]) {
        listening = false;
        buzz([60, 40, 60]);
        status.textContent = 'Oops! Watch again.';
        void pause(800).then(show);
        return;
      }
      at++;
      if (at < length) return;
      listening = false;
      buzz(30);
      floatText(innerWidth / 2, innerHeight / 2, `${length} done!`, 'good');
      if (length === LONGEST) return done();
      length++;
      status.textContent = 'Nice!';
      void pause(700).then(show);
    }),
  );

  root.replaceChildren(status, h('div', { class: 'pads' }, ...pads));
  void show();
  return {
    stop: () => void (stopped = true),
    input: () => [...taps],
  };
};
