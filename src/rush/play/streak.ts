// What answering feels like: a "+1" or "−1" where the finger landed, a buzz, a
// count of right answers in a row, and the bonus for every 5. The room scores the
// bonus itself; this only shows it.
import { h } from '../../party/dom';
import { buzz, floatText, replay } from '../fx';
import { STREAK, STREAK_BONUS } from '../games/types';

export function streak(cost = 1): { label: HTMLElement; answer(right: boolean, at: { clientX: number; clientY: number }): void } {
  const label = h('div', { class: 'streak' }, ' ');
  let row = 0;
  return {
    label,
    answer(right, at) {
      row = right ? row + 1 : 0;
      const bonus = right && row % STREAK === 0;
      floatText(at.clientX, at.clientY - 50, right ? '+1' : `−${cost}`, right ? 'good' : 'bad');
      if (bonus) floatText(innerWidth / 2, at.clientY - 120, `Bonus +${STREAK_BONUS}!`, 'good');
      buzz(bonus ? [40, 30, 80] : right ? 20 : [60, 40, 60]);
      label.textContent = row >= 3 ? `${'🔥'.repeat(Math.min(3, Math.floor(row / 3)))} ${row} in a row!` : ' ';
      if (row >= 3) replay(label, 'bumped');
    },
  };
}
