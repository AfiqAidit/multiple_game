// Small celebrations and feedback: confetti, rising numbers, a big countdown,
// phone buzz and numbers that count up.
import { h } from '../party/dom';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLOURS = ['#ffd43b', '#ff4e50', '#2e7bff', '#25c17b', '#ffffff', '#ff8ad8'];

export function confetti(count = 90, colours = COLOURS): void {
  if (calm()) return;
  for (let i = 0; i < count; i++) {
    const piece = h('span', { class: 'confetti' });
    piece.style.background = colours[i % colours.length];
    piece.style.left = `${Math.random() * 100}vw`;
    document.body.append(piece);
    const fall = piece.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg)' },
        { transform: `translate(${(Math.random() - 0.5) * 30}vw, ${108 + Math.random() * 20}vh) rotate(${(Math.random() * 6 - 3) * 360}deg)` },
      ],
      { duration: 1700 + Math.random() * 1700, delay: Math.random() * 350, easing: 'cubic-bezier(0.3, 0.5, 0.6, 1)', fill: 'both' },
    );
    fall.onfinish = () => piece.remove();
  }
}

/** A short word that rises from a point and fades, such as "+1". */
export function floatText(x: number, y: number, text: string, kind = ''): void {
  const el = h('span', { class: `float ${kind}` }, text);
  el.style.left = `${x + (Math.random() - 0.5) * 40}px`;
  el.style.top = `${y}px`;
  document.body.append(el);
  setTimeout(() => el.remove(), 750);
}

/** One huge word in the middle of the page: 3, 2, 1, Go! */
export function splash(text: string): void {
  document.querySelector('.splash')?.remove();
  const el = h('div', { class: 'splash', 'aria-hidden': 'true' }, h('span', {}, text));
  document.body.append(el);
  setTimeout(() => el.remove(), 800);
}

/** Starts a one-off animation class again, even if it is still running. */
export function replay(el: Element, name: string): void {
  el.classList.remove(name);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(name);
}

/** A tap on the wrist, on phones that allow it. */
export function buzz(pattern: number | number[]): void {
  navigator.vibrate?.(pattern);
}

export function countUp(el: HTMLElement, to: number, ms = 1100): void {
  const show = (value: number) => (el.textContent = String(Math.round(value)));
  if (calm()) return void show(to);
  const began = performance.now();
  const step = (now: number) => {
    const part = Math.min(1, (now - began) / ms);
    show(to * (1 - (1 - part) ** 3));
    if (part < 1) requestAnimationFrame(step);
  };
  show(0);
  requestAnimationFrame(step);
}
