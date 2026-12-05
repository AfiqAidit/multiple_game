import { h } from '../../party/dom';
import { oddPicture } from '../art';
import type { Grid } from '../games/odd';
import { petUrl } from '../pets';
import { streak } from './streak';
import { pause, type Start } from './types';

export const startOdd: Start<Grid[]> = (root, grids, done) => {
  const taps: number[] = [];
  let stopped = false;
  let locked = false;
  const run = streak();
  // Fetched ahead, so a grid of pets never appears as empty squares.
  for (const { item } of grids.slice(0, 24)) if (item.kind === 'pet') new Image().src = petUrl(item.pet);

  function draw(): void {
    const grid = grids[taps.length];
    const cells = Array.from({ length: grid.size * grid.size }, (_, i) =>
      h(
        'button',
        {
          class: 'cell',
          type: 'button',
          'aria-label': `Square ${i + 1}`,
          onpointerdown: (event: PointerEvent) => {
            event.preventDefault();
            if (locked || stopped) return;
            locked = true;
            taps.push(i);
            run.answer(i === grid.at, event);
            cells[i].classList.add(i === grid.at ? 'right' : 'wrong');
            cells[grid.at].classList.add('right');
            void pause(220).then(() => {
              if (stopped) return;
              locked = false;
              if (taps.length >= grids.length) return done();
              draw();
            });
          },
        },
        oddPicture(grid.item, i === grid.at),
      ),
    );
    const board = h('div', { class: `cells ${grid.size >= 5 ? 'dense' : ''}`, style: `--size:${grid.size}` }, ...cells);
    // The level tells players, and whoever is tuning the game, how far they got.
    root.replaceChildren(h('p', { class: 'status' }, `Level ${grid.size - 2}`), run.label, board);
  }

  draw();
  return {
    stop: () => void (stopped = true),
    input: () => [...taps],
  };
};
