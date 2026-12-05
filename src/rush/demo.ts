// A little moving picture of each mini-game, shown before it starts so nobody has
// to read instructions in a hurry.
import { h } from '../party/dom';
import { faceSvg } from './art';
import type { GameId } from './games';
import type { Face } from './games/odd';
import { CHOICES, petUrl } from './pets';

export function demo(game: GameId): HTMLElement {
  const box = (...children: HTMLElement[]) => h('div', { class: `demo demo-${game}`, 'aria-hidden': 'true' }, ...children);
  if (game === 'tap') {
    return box(h('div', { class: 'd-button' }, 'TAP'), h('span', { class: 'd-finger' }, '👆'), h('span', { class: 'd-plus' }, '+1'));
  }
  if (game === 'memory') {
    return box(h('div', { class: 'd-pads' }, h('i', {}), h('i', {}), h('i', {}), h('i', {})), h('span', { class: 'd-eyes' }, '👀'));
  }
  if (game === 'maths') {
    return box(
      h('div', { class: 'd-sum' }, '7 + 5'),
      h('div', { class: 'd-options' }, h('i', {}, '10'), h('i', { class: 'd-answer' }, '12'), h('i', {}, '13')),
    );
  }
  if (game === 'odd') {
    const smile: Face = { brows: 'flat', eyes: 'open', look: 0, mouth: 'smile', cheeks: true };
    const wink: Face = { ...smile, eyes: 'wink' };
    return box(h('div', { class: 'd-grid' }, ...Array.from({ length: 9 }, (_, i) => h('i', { class: i === 5 ? 'd-odd' : '' }, faceSvg(i === 5 ? wink : smile, 0)))));
  }
  if (game === 'pop') {
    const pet = (index: number) => h('img', { src: petUrl(CHOICES[index]), alt: '' });
    return box(
      h('div', { class: 'd-holes' }, h('i', {}, pet(2)), h('i', {}, h('b', {}, '💣')), h('i', {}, pet(13))),
      h('span', { class: 'd-tap' }, '👆'),
    );
  }
  if (game === 'swipe') {
    return box(
      h('div', { class: 'd-card' }, h('b', {})),
      h('div', { class: 'd-card red' }, h('b', {})),
      h('span', { class: 'd-hand' }, '👆'),
    );
  }
  if (game === 'balloon') {
    return box(h('div', { class: 'd-balloon' }), h('span', { class: 'd-bank' }, 'Bank!'));
  }
  return box(
    h('div', { class: 'd-hearts' }, ...Array.from({ length: 5 }, (_, i) => h('i', { class: i === 4 ? 'd-lose' : '' }, '♥'))),
    h('div', { class: 'd-track' }, h('b', {}), h('i', {})),
    h('span', { class: 'd-stop' }, 'STOP!'),
  );
}
