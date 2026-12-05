// The on-screen controls for phones and tablets: a floating stick on the left, a look
// area and buttons on the right. Built here rather than in index.html, and shown only
// on touch screens while a round is being played.
import type { Input } from '../input';
import type { Use } from '../net/protocol';
import { lockZoom } from './pageZoom';
import { Fingers, MOUSE } from './touchFingers';
import { anchorStick, lookTurn, readStick, type ZoomBox } from './touchMath';
import { useTouchHelp } from './touchHelp';
import './touch.css';

export interface TouchActions {
  use(kind: Use): void;
  fire(): void;
  menu(): void;
}

export interface TouchState {
  /** Whether the forest, not a menu, is on screen. */
  playing: boolean;
  role: 'deer' | 'hunter' | null;
  /** Out of the round and flying a camera. */
  watching: boolean;
  /** The button the corner hint is talking about, if any. */
  hint?: Use;
  /** Whether a bolt could be fired right now. */
  ready: boolean;
  /** How much of the pause between shots has passed, 0 to 1. Absent when not reloading. */
  reloaded?: number;
}

const NS = 'http://www.w3.org/2000/svg';

/** One simple line drawing for each button. */
const ICONS = {
  use: 'M5 19c0-9 6-14 14-14 0 8-5 14-14 14zM5 19l8-8',
  headbutt: 'M4 12h13M12 6l6 6-6 6',
  look: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  fire: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 1v6M12 17v6M1 12h6M17 12h6',
  menu: 'M8 5v14M16 5v14',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
} as const;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement) {
  const made = document.createElement(tag);
  made.className = className;
  parent?.append(made);
  return made;
}

function button(className: string, icon: keyof typeof ICONS, label: string, name: string, parent: HTMLElement) {
  const made = element('button', `t-button ${className}`, parent);
  made.type = 'button';
  made.setAttribute('aria-label', name);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICONS[icon]);
  svg.append(path);
  made.append(svg);
  if (label) element('span', '', made).textContent = label;
  return made;
}

interface Control {
  /** Called the moment a finger lands on the button. */
  press(): void;
  /** Called when that finger lifts, or is taken away. */
  release?(): void;
  /** Whether a finger on the button can also drag to turn the view, as when aiming. */
  turns?: boolean;
}

export function createTouch(input: Input, actions: TouchActions) {
  document.documentElement.classList.add('touch');
  useTouchHelp();
  const layer = element('div', 't-layer');
  layer.hidden = true;
  // A long press must not open a menu or select anything while playing.
  layer.addEventListener('contextmenu', (event) => event.preventDefault());

  // The whole screen: what a finger lands on when it is not on a button.
  element('div', 't-surface', layer);
  element('div', 't-ghost', layer);
  const ring = element('div', 't-ring', layer);
  ring.hidden = true;
  const knob = element('div', 't-knob', ring);

  const menu = button('t-menu', 'menu', '', 'Menu', layer);
  const deer = element('div', 't-actions t-deer', layer);
  const use = button('t-use', 'use', 'Use', 'Use', deer);
  const headbutt = button('t-headbutt', 'headbutt', 'Headbutt', 'Headbutt', deer);
  const look = button('t-look', 'look', 'Look', 'Look around', deer);
  const hunter = element('div', 't-actions t-hunter', layer);
  const fire = button('t-fire', 'fire', 'Fire', 'Fire', hunter);
  const flyer = element('div', 't-actions t-flyer', layer);
  const rise = button('t-rise', 'up', '', 'Rise', flyer);
  const sink = button('t-sink', 'down', '', 'Sink', flyer);
  document.body.append(layer);

  const controls = new Map<Element, Control>([
    [menu, { press: actions.menu }],
    [use, { press: () => actions.use('use') }],
    [headbutt, { press: () => actions.use('headbutt') }],
    [look, { press: () => actions.use('look') }],
    // Aiming with the thumb that fires: drag from the button to turn, tap it to shoot.
    [fire, { press: actions.fire, turns: true }],
    [rise, { press: () => input.hold('Space', true), release: () => input.hold('Space', false) }],
    [sink, { press: () => input.hold('KeyC', true), release: () => input.hold('KeyC', false) }],
  ]);

  // Every finger has a job until it lifts. They are told apart by id, so the stick, a
  // thumb turning the view and a button can all be down together.
  const fingers = new Fingers();
  interface Held {
    /** Where the finger landed. */
    x: number;
    y: number;
    /** Where it was at the last move. */
    lastX: number;
    lastY: number;
    running: boolean;
    button?: HTMLElement;
  }
  const held = new Map<number, Held>();
  /** How many times the page is zoomed in. Above 1 only if zooming was not prevented. */
  let zoom = 1;
  const radius = () => ring.offsetWidth / 2 || 56;

  const letGoOfStick = () => {
    ring.hidden = true;
    ring.classList.remove('run');
    Object.assign(input.analog, { forward: 0, right: 0, run: false });
  };

  /** Undoes what a finger was doing. Safe to call for a finger that is already gone. */
  const finish = (id: number, job: string | undefined) => {
    const was = held.get(id);
    held.delete(id);
    if (job === 'stick') letGoOfStick();
    if (job === 'button' && was?.button) {
      was.button.classList.remove('down');
      controls.get(was.button)?.release?.();
    }
  };

  const down = (id: number, target: EventTarget | null, x: number, y: number) => {
    const rect = layer.getBoundingClientRect();
    const button = target instanceof Element ? (target.closest('.t-button') as HTMLElement | null) : null;
    const control = button ? controls.get(button) : undefined;
    const side = x - rect.left < rect.width / 2 ? 'left' : 'right';
    const finger = fingers.land(id, side, control ? { turns: !!control.turns } : null);
    held.set(id, { x, y, lastX: x, lastY: y, running: false, button: button ?? undefined });
    if (finger.job === 'stick') {
      // Measured while visible, since a hidden element has no size.
      ring.hidden = false;
      const at = anchorStick(x - rect.left, y - rect.top, radius(), rect.width, rect.height);
      ring.style.transform = `translate(${at.x - radius()}px, ${at.y - radius()}px)`;
      knob.style.transform = '';
      // The stick is measured from where the ring ended up, not where the thumb landed.
      Object.assign(held.get(id)!, { x: at.x + rect.left, y: at.y + rect.top });
    } else if (finger.job === 'button' && button && control) {
      button.classList.add('down');
      control.press();
    }
  };

  const move = (id: number, x: number, y: number) => {
    const mine = held.get(id);
    const finger = fingers.get(id);
    if (!mine || !finger) return;
    if (finger.job === 'stick') {
      const reading = readStick(x - mine.x, y - mine.y, radius(), mine.running);
      mine.running = reading.run;
      knob.style.transform = `translate(${reading.knob.x}px, ${reading.knob.y}px)`;
      ring.classList.toggle('run', reading.run);
      Object.assign(input.analog, { forward: reading.forward, right: reading.right, run: reading.run });
    }
    if (finger.turns) {
      const turn = lookTurn(x - mine.lastX, y - mine.lastY, undefined, zoom);
      input.turn(turn.yaw, turn.pitch);
    }
    mine.lastX = x;
    mine.lastY = y;
  };

  const up = (id: number) => finish(id, fingers.lift(id)?.job);

  /** Lets go of any finger the screen no longer has, such as one lost to a system gesture. */
  const reconcile = (present: TouchList) => {
    for (const { id, finger } of fingers.keepOnly(Array.from(present, (t) => t.identifier))) finish(id, finger.job);
  };

  // Touch events are used for fingers because a browser always lets them be cancelled,
  // which keeps scrolling, pinch and double-tap zoom away from the game.
  const options = { passive: false } as const;
  const stop = (event: TouchEvent) => {
    if (event.cancelable) event.preventDefault();
  };
  layer.addEventListener(
    'touchstart',
    (event) => {
      stop(event);
      reconcile(event.touches);
      for (const t of Array.from(event.changedTouches)) down(t.identifier, t.target, t.clientX, t.clientY);
    },
    options,
  );
  layer.addEventListener(
    'touchmove',
    (event) => {
      stop(event);
      for (const t of Array.from(event.changedTouches)) move(t.identifier, t.clientX, t.clientY);
    },
    options,
  );
  const ended = (event: TouchEvent) => {
    stop(event);
    for (const t of Array.from(event.changedTouches)) up(t.identifier);
    reconcile(event.touches);
  };
  layer.addEventListener('touchend', ended, options);
  layer.addEventListener('touchcancel', ended, options);

  // A mouse or pen, as when trying the controls on a computer. Touches arrive above.
  layer.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || event.button !== 0 || fingers.get(MOUSE)) return;
    event.preventDefault();
    down(MOUSE, event.target, event.clientX, event.clientY);
  });
  addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'touch') move(MOUSE, event.clientX, event.clientY);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    addEventListener(type, (event) => {
      if (event.pointerType !== 'touch') up(MOUSE);
    });
  }

  // If the page does get zoomed, the controls follow the part that is in view.
  const box = (found: ZoomBox | null, scale: number) => {
    zoom = scale;
    const style = layer.style;
    for (const side of ['left', 'top', 'width', 'height'] as const) {
      if (found) style[side] = `${found[side]}px`;
      else style.removeProperty(side);
    }
    style.right = found ? 'auto' : '';
    style.bottom = found ? 'auto' : '';
  };
  lockZoom(box);

  /** Keeps the ring and buttons sized for the screen: larger on tablets. */
  const size = () => {
    if (zoom === 1) layer.classList.toggle('big', innerWidth >= 700 && innerHeight >= 600);
  };
  addEventListener('resize', size);
  size();

  let shown = false;
  return {
    /** Called often. Only changes the page when something differs. */
    update({ playing, role, watching, hint, ready, reloaded }: TouchState): void {
      const show = playing && role !== null;
      if (show !== shown) {
        shown = show;
        layer.hidden = !show;
        document.documentElement.classList.toggle('playing', show);
        if (!show) {
          for (const { id, finger } of fingers.clear()) finish(id, finger.job);
          letGoOfStick();
          input.hold('Space', false);
          input.hold('KeyC', false);
        }
      }
      if (!show) return;
      deer.hidden = role !== 'deer' || watching;
      hunter.hidden = role !== 'hunter' || watching;
      flyer.hidden = !watching;
      use.classList.toggle('hot', hint === 'use');
      headbutt.classList.toggle('hot', hint === 'headbutt');
      fire.classList.toggle('wait', !ready);
      fire.classList.toggle('reloading', reloaded !== undefined);
      if (reloaded !== undefined) fire.style.setProperty('--reload', reloaded.toFixed(2));
    },
  };
}
