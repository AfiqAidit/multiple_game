import { h } from '../../party/dom';
import { floatText, replay } from '../fx';
import { tap } from '../games/tap';
import type { Start } from './types';

export const startTap: Start<null> = (root) => {
  const buckets: number[] = Array(tap.seconds).fill(0);
  const begun = performance.now();
  let total = 0;
  let stopped = false;
  const count = h('div', { class: 'tap-count' }, '0');
  const button = h('button', { class: 'tap-button', type: 'button' }, 'TAP');
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (stopped) return;
    const second = Math.min(buckets.length - 1, Math.floor((performance.now() - begun) / 1000));
    buckets[second]++;
    count.textContent = String(++total);
    replay(button, 'press');
    floatText(event.clientX, event.clientY - 50, total % 25 === 0 ? `${total}!` : '+1', 'good');
  });
  root.replaceChildren(count, button);
  return {
    stop: () => void (stopped = true),
    input: () => [...buckets],
  };
};
