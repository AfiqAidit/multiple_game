// The mission list, team progress, timer, progress bar and messages drawn over
// the game.
import { isTouch } from '../client/device';
import { spotNear } from './game';
import type { Activity, Forest, SpotKind } from './layout';
import { isDone, nearestSpot, openSpots, type Mission } from './missions';
import { DURATION, headingTowards, turnBetween } from './mover';
import { SPOT_COLOURS } from './render/markers';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export const MISSION_NAMES: Record<SpotKind, string> = {
  berries: 'Eat berries',
  meadow: 'Graze in meadows',
  scratch: 'Rub antlers',
  pond: 'Drink at the pond',
};

export const clock = (seconds: number) => {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** Writes text only when it changes, so the page is not redrawn every frame. */
function write(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export interface HudState {
  team: { done: number; target: number };
  timeLeft: number;
  /** Whether any hunter can still shoot. Absent when no player is hunting. */
  armed?: boolean;
  /** Seconds left in the final chase, or 0 before it. */
  chase: number;
  /** Your own crossbow. Only hunters have one. */
  crossbow?: number;
  /** Your own deer. Hunters have none. */
  deer?: { x: number; z: number; yaw: number; activity: Activity | null; activityLeft: number };
}

const CLOSED = 'antler-missions-closed';

/** Whether the mission list was left closed. Storage may be blocked. */
function readClosed(): boolean {
  try {
    return localStorage.getItem(CLOSED) === 'yes';
  } catch {
    return false;
  }
}

export function createHud(forest: Forest) {
  let closed = readClosed();

  let rows: { mission: Mission; row: HTMLElement; arrow: HTMLElement; detail: HTMLElement }[] = [];
  let toastTimer = 0;

  return {
    /** Closes the mission list down to its heading, or opens it again. */
    fold(): void {
      closed = !closed;
      try {
        localStorage.setItem(CLOSED, closed ? 'yes' : 'no');
      } catch {
        // The choice then lasts only until the page is closed.
      }
    },

    /** Builds the list for a new round. The missions are updated in place. */
    show(missions: Mission[]): void {
      rows = missions.map((mission) => {
        const row = document.createElement('li');
        row.style.setProperty('--colour', SPOT_COLOURS[mission.kind]);
        const name = document.createElement('span');
        name.textContent = MISSION_NAMES[mission.kind];
        const detail = document.createElement('small');
        const arrow = document.createElement('i');
        arrow.setAttribute('aria-hidden', 'true');
        row.append(name, detail, arrow);
        return { mission, row, arrow, detail };
      });
      $('list').replaceChildren(...rows.map((r) => r.row));
      $('toast').hidden = true;
    },

    update({ team, timeLeft, armed, chase, crossbow, deer }: HudState): void {
      $('missions').hidden = false;
      // A hunter practising alone has no deer team to report on.
      $('team').style.visibility = chase > 0 || team.target > 0 ? 'visible' : 'hidden';
      write($('heading'), chase > 0 ? 'Chase' : 'Team missions');
      write($('count'), chase > 0 ? '' : `${team.done}/${team.target}`);
      // During the chase the clock counts down the hunters' survival instead.
      write($('timer'), clock(chase > 0 ? chase : timeLeft));
      $('timer').classList.toggle('urgent', chase > 0 || timeLeft <= 30);
      // Deer only learn whether the danger remains, never how many bolts.
      const warning = chase > 0 ? 'The hunters are out of bolts!' : armed ? 'The hunters still have bolts' : '';
      write($('threat'), crossbow === undefined || chase > 0 ? warning : '');
      const listed = deer !== undefined && chase <= 0;
      $('fold').hidden = !listed;
      $('missions').classList.toggle('closed', listed && closed);
      write($('fold'), isTouch ? (closed ? 'Show list' : 'Hide') : closed ? 'Tab: show list' : 'Tab: close');
      $('quiver').hidden = crossbow === undefined;
      if (crossbow !== undefined) {
        const pips = $('pips').children;
        for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('spent', i >= crossbow);
        $('quiver').setAttribute('aria-label', `${crossbow} bolts left`);
      }
      $('list').hidden = !deer || chase > 0;
      $('progress').hidden = true;
      if (!deer || chase > 0) return;

      const near = spotNear(forest, deer);
      for (const { mission, row, arrow, detail } of rows) {
        const done = isDone(mission);
        const open = openSpots(forest, mission);
        const here = near !== undefined && open.includes(near);
        // Standing somewhere that has already counted for this task.
        const used = !done && !here && near?.kind === mission.kind;
        const spot = nearestSpot(forest, mission, deer);
        row.classList.toggle('done', done);
        row.classList.toggle('here', here);
        let note = 'Done';
        if (here) note = isTouch ? 'Tap Use' : 'Press E';
        else if (spot) {
          const distance = Math.max(Math.hypot(spot.x - deer.x, spot.z - deer.z) - spot.stand, 0);
          note = used ? `Another: ${Math.round(distance)} m` : `${Math.round(distance)} m`;
        }
        write(detail, done ? note : `${mission.places.length}/${mission.need} · ${note}`);
        // Points towards the place, relative to where the camera looks.
        if (spot) {
          const turn = turnBetween(deer.yaw, headingTowards(spot.x - deer.x, spot.z - deer.z));
          arrow.style.transform = `rotate(${-turn}rad)`;
        }
        write(arrow, done || here ? '' : '↑');
      }

      const { activity, activityLeft } = deer;
      if (activity !== null && activity !== 'headbutt' && activity !== 'look') {
        $('progress').hidden = false;
        const part = 1 - activityLeft / DURATION[activity];
        $('bar').style.width = `${Math.max(0, Math.min(part, 1)) * 100}%`;
      }
    },

    hide(): void {
      for (const id of ['missions', 'progress', 'toast', 'quiver']) $(id).hidden = true;
    },

    toast(message: string, tone: 'good' | 'warn' | 'alert' = 'good'): void {
      const toast = $('toast');
      toast.dataset.tone = tone;
      toast.textContent = message;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => (toast.hidden = true), 2500);
    },
  };
}
