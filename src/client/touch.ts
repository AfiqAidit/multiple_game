// The on-screen controls for phones and tablets: a floating stick on the left, a look
// area and buttons on the right. Built here rather than in index.html, and shown only
// on touch screens while a round is being played.
import type { Input } from '../input';
import type { Use } from '../net/protocol';
import { anchorStick, lookTurn, readStick } from './touchMath';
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

/** Calls `press` the moment a finger lands, and `release` when it lifts or is taken away. */
/** Keeps a finger's events coming to one element even when it slides off. Harmless if refused. */
function capture(target: HTMLElement, id: number): void {
  try {
    target.setPointerCapture(id);
  } catch {
    // The pointer is already gone, so there is nothing to follow.
  }
}

function pressable(target: HTMLElement, press: () => void, release?: () => void): void {
  let held: number | null = null;
  target.addEventListener('pointerdown', (event) => {
    if (held !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    held = event.pointerId;
    capture(target, event.pointerId);
    target.classList.add('down');
    press();
  });
  const lifted = (event: PointerEvent) => {
    if (event.pointerId !== held) return;
    held = null;
    target.classList.remove('down');
    release?.();
  };
  target.addEventListener('pointerup', lifted);
  target.addEventListener('pointercancel', lifted);
  target.addEventListener('lostpointercapture', lifted);
}

export function createTouch(input: Input, actions: TouchActions) {
  document.documentElement.classList.add('touch');
  useTouchHelp();
  const layer = element('div', 't-layer');
  layer.hidden = true;
  // A long press must not open a menu or select anything while playing.
  layer.addEventListener('contextmenu', (event) => event.preventDefault());

  const surface = element('div', 't-surface', layer);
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

  pressable(menu, actions.menu);
  pressable(use, () => actions.use('use'));
  pressable(headbutt, () => actions.use('headbutt'));
  pressable(look, () => actions.use('look'));
  pressable(fire, actions.fire);
  pressable(rise, () => input.hold('Space', true), () => input.hold('Space', false));
  pressable(sink, () => input.hold('KeyC', true), () => input.hold('KeyC', false));

  // The two thumbs are told apart by the pointer's id, so both can be down at once.
  let stick: { id: number; x: number; y: number; running: boolean } | null = null;
  let turning: { id: number; x: number; y: number } | null = null;
  const radius = () => ring.offsetWidth / 2 || 56;

  const letGoOfStick = () => {
    stick = null;
    ring.hidden = true;
    ring.classList.remove('run');
    Object.assign(input.analog, { forward: 0, right: 0, run: false });
  };

  surface.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const left = event.clientX < innerWidth / 2;
    if (left && (!stick || stick.id === event.pointerId)) {
      // Measured while visible, since a hidden element has no size.
      ring.hidden = false;
      const at = anchorStick(event.clientX, event.clientY, radius(), innerWidth, innerHeight);
      ring.style.transform = `translate(${at.x - radius()}px, ${at.y - radius()}px)`;
      knob.style.transform = '';
      stick = { id: event.pointerId, x: at.x, y: at.y, running: false };
      capture(surface, event.pointerId);
    } else if (!left && (!turning || turning.id === event.pointerId)) {
      turning = { id: event.pointerId, x: event.clientX, y: event.clientY };
      capture(surface, event.pointerId);
    }
  });

  surface.addEventListener('pointermove', (event) => {
    if (stick?.id === event.pointerId) {
      const reading = readStick(event.clientX - stick.x, event.clientY - stick.y, radius(), stick.running);
      stick.running = reading.run;
      knob.style.transform = `translate(${reading.knob.x}px, ${reading.knob.y}px)`;
      ring.classList.toggle('run', reading.run);
      Object.assign(input.analog, { forward: reading.forward, right: reading.right, run: reading.run });
    } else if (turning?.id === event.pointerId) {
      const turn = lookTurn(event.clientX - turning.x, event.clientY - turning.y);
      turning.x = event.clientX;
      turning.y = event.clientY;
      input.turn(turn.yaw, turn.pitch);
    }
  });

  const lift = (event: PointerEvent) => {
    if (stick?.id === event.pointerId) letGoOfStick();
    if (turning?.id === event.pointerId) turning = null;
  };
  surface.addEventListener('pointerup', lift);
  surface.addEventListener('pointercancel', lift);
  surface.addEventListener('lostpointercapture', lift);

  /** Keeps the ring and buttons sized for the screen: larger on tablets. */
  const size = () => layer.classList.toggle('big', innerWidth >= 700 && innerHeight >= 600);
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
          letGoOfStick();
          turning = null;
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
