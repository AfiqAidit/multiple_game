import { h } from '../../party/dom';
import { buzz, confetti, replay } from '../fx';
import { ATTEMPTS, BAR_BONUS, HIT, judge, LIVES, LONGEST_MS, PAUSE_MS, position, type Attempt } from '../games/bar';
import { STREAK } from '../games/types';
import { pause, type Start } from './types';

export const startBar: Start<Attempt[]> = (root, attempts, done) => {
  const stops: number[] = [];
  let lives = LIVES;
  let row = 0;
  let began = performance.now();
  let frame = 0;
  let stopped = false;
  let frozen = false;

  const hearts = Array.from({ length: LIVES }, () => h('span', { class: 'heart' }, '♥'));
  const life = h('div', { class: 'hearts' }, ...hearts);
  const label = h('p', { class: 'streak' });
  const marker = h('div', { class: 'marker' });
  const zone = h('div', { class: 'zone' });
  const note = h('p', { class: 'bar-note' }, ' ');
  const track = h('div', { class: 'track-bar' }, zone, marker);
  const button = h('button', { class: 'stop-button', type: 'button' }, 'STOP');

  function begin(): void {
    const attempt = attempts[stops.length];
    zone.style.left = `${(attempt.center - attempt.width) * 100}%`;
    zone.style.width = `${attempt.width * 200}%`;
    note.textContent = ' ';
    began = performance.now();
    frozen = false;
    frame = requestAnimationFrame(loop);
  }

  function loop(): void {
    if (stopped || frozen) return;
    const ms = performance.now() - began;
    if (ms >= LONGEST_MS) return void stop(LONGEST_MS);
    marker.style.left = `${position(attempts[stops.length], ms) * 100}%`;
    frame = requestAnimationFrame(loop);
  }

  function stop(at: number): void {
    if (frozen || stopped) return;
    frozen = true;
    cancelAnimationFrame(frame);
    const attempt = attempts[stops.length];
    const ms = Math.min(Math.round(at), LONGEST_MS);
    const got = judge(attempt, ms);
    stops.push(ms);
    marker.style.left = `${position(attempt, ms) * 100}%`;
    if (got === null) {
      row = 0;
      lives--;
      hearts[lives].classList.add('gone');
      note.textContent = ms >= LONGEST_MS ? 'Too slow!' : 'Missed!';
      replay(life, 'hurt');
      buzz([80, 50, 80]);
    } else {
      row++;
      const perfect = got >= HIT * 2 - 2;
      const bonus = row % STREAK === 0;
      note.textContent = bonus ? `+${got} and a +${BAR_BONUS} bonus!` : perfect ? `Perfect! +${got}` : `+${got}`;
      if (bonus || perfect) confetti(bonus ? 60 : 30);
      buzz(bonus ? [40, 30, 80] : 40);
    }
    label.textContent = row >= 2 ? `${row} hits in a row` : ' ';
    if (lives === 0) note.textContent = 'Out of hearts!';
    void pause(lives === 0 ? 1100 : PAUSE_MS).then(() => {
      if (stopped) return;
      if (lives === 0 || stops.length >= ATTEMPTS) return done();
      begin();
    });
  }

  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    stop(performance.now() - began);
  });
  label.textContent = ' ';
  root.replaceChildren(life, label, track, note, button);
  begin();
  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
    },
    input: () => [...stops],
  };
};
