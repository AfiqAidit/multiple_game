import { h } from '../../party/dom';
import { BOMB_COST, HOLES, type Pop } from '../games/pop';
import { petUrl } from '../pets';
import { streak } from './streak';
import type { Start } from './types';

export const startPop: Start<Pop[]> = (root, pops) => {
  const tapped: number[] = [];
  const begun = performance.now();
  let next = 0;
  /** Which pop-up is in each hole, or null. */
  const inside: (number | null)[] = Array(HOLES).fill(null);
  const leaves: number[] = Array(HOLES).fill(0);
  const run = streak(BOMB_COST);
  const holes = Array.from({ length: HOLES }, (_, i) => h('button', { class: 'hole', type: 'button', 'aria-label': `Hole ${i + 1}` }));

  const empty = (hole: number): void => {
    inside[hole] = null;
    holes[hole].replaceChildren();
    holes[hole].classList.remove('bonk', 'boom');
  };

  holes.forEach((button, hole) =>
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      const index = inside[hole];
      if (index === null) return;
      const bomb = pops[index].pet === null;
      tapped.push(index);
      inside[hole] = null;
      // Left showing for a moment, so the tap can be seen to land.
      leaves[hole] = performance.now() - begun + 180;
      button.classList.add(bomb ? 'boom' : 'bonk');
      run.answer(!bomb, event);
    }),
  );

  const timer = setInterval(() => {
    const ms = performance.now() - begun;
    for (let hole = 0; hole < HOLES; hole++) if (leaves[hole] && ms >= leaves[hole]) {
      leaves[hole] = 0;
      empty(hole);
    }
    for (; next < pops.length && pops[next].at <= ms; next++) {
      const { hole, pet, stay, at } = pops[next];
      // A pop-up that is already over, after a refresh part-way through, is skipped.
      if (at + stay < ms) continue;
      empty(hole);
      inside[hole] = next;
      leaves[hole] = at + stay;
      holes[hole].append(pet === null ? h('span', { class: 'critter bomb' }, '💣') : h('img', { class: 'critter', src: petUrl(pet), alt: '' }));
    }
  }, 40);

  root.replaceChildren(run.label, h('div', { class: 'holes' }, ...holes));
  return {
    stop: () => clearInterval(timer),
    input: () => [...tapped],
  };
};
