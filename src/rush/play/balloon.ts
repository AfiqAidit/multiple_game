import { h } from '../../party/dom';
import { buzz, confetti, floatText, replay } from '../fx';
import { BALLOONS, MOST_PUMPS } from '../games/balloon';
import { pause, type Start } from './types';

const COLOURS = ['#f0356b', '#ffb21c', '#25b872', '#b45cff', '#ff7a2f', '#18b6c9', '#ff5fb0', '#8bc926'];

export const startBalloon: Start<number[]> = (root, bursts, done) => {
  /** Pumps in each finished balloon, banked or burst. */
  const pumped: number[] = [];
  let pumps = 0;
  let stopped = false;
  let busy = false;

  const label = h('p', { class: 'status' });
  const skin = h('div', { class: 'balloon' });
  const pot = h('div', { class: 'pot' });
  const pumpButton = h('button', { class: 'pump', type: 'button' }, 'Pump');
  const bankButton = h('button', { class: 'bank', type: 'button' }, 'Bank');

  function show(): void {
    skin.style.setProperty('--grown', String(0.42 + Math.min(pumps, 30) * 0.024));
    skin.classList.toggle('tense', pumps >= 12);
    pot.textContent = `+${pumps}`;
    bankButton.disabled = pumps === 0;
  }

  function fresh(): void {
    if (stopped) return;
    if (pumped.length >= BALLOONS) return done();
    pumps = 0;
    busy = false;
    label.textContent = `Balloon ${pumped.length + 1} of ${BALLOONS}`;
    skin.style.setProperty('--skin', COLOURS[pumped.length % COLOURS.length]);
    skin.classList.remove('burst', 'banked');
    show();
  }

  pumpButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (stopped || busy) return;
    pumps++;
    if (pumps >= bursts[pumped.length] || pumps >= MOST_PUMPS) {
      busy = true;
      pumped.push(pumps);
      skin.classList.add('burst');
      pot.textContent = 'POP!';
      bankButton.disabled = true;
      buzz([120, 60, 160]);
      return void pause(750).then(fresh);
    }
    replay(skin, 'puff');
    buzz(8);
    show();
  });

  bankButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (stopped || busy || pumps === 0) return;
    busy = true;
    pumped.push(pumps);
    skin.classList.add('banked');
    floatText(event.clientX, event.clientY - 60, `+${pumps}`, 'good');
    if (pumps >= 15) confetti(36);
    buzz(40);
    void pause(450).then(fresh);
  });

  root.replaceChildren(label, h('div', { class: 'sky' }, skin), pot, h('div', { class: 'pump-row' }, pumpButton, bankButton));
  fresh();
  return {
    stop() {
      // Whatever is still in an unburst balloon when time runs out is kept.
      if (!stopped && !busy && pumps > 0) pumped.push(pumps);
      stopped = true;
    },
    input: () => [...pumped],
  };
};
