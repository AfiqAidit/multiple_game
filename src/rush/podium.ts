// The three players who earned the most, on a podium with their pets.
import { h } from '../party/dom';
import type { State } from './link';
import { petUrl } from './pets';

export function podium(mvps: { id: number; total: number }[], players: State['players']): HTMLElement {
  // Second on the left, first in the middle, third on the right.
  const places = [
    ['second', mvps[1]],
    ['first', mvps[0]],
    ['third', mvps[2]],
  ] as const;
  return h(
    'div',
    { class: 'podium' },
    ...places.map(([place, mvp]) => {
      const player = mvp && players.find((p) => p.id === mvp.id);
      return player
        ? h(
            'div',
            { class: `step ${place}` },
            h('img', { src: petUrl(player.pet), alt: '' }),
            h('span', {}, player.name),
            h('div', {}, String(Math.round(mvp.total))),
          )
        : h('span', {});
    }),
  );
}
