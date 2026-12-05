// The timer, hunger bar, progress bar and messages drawn over the game.
import { hungerLevel } from './hunger';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export const clock = (seconds: number) => {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** Writes text only when it changes, so the page is not redrawn every frame. */
function write(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export interface HudState {
  timeLeft: number;
  /** Whether any hunter can still shoot. Absent when no player is hunting. */
  armed?: boolean;
  /** Seconds left in the final chase, or 0 before it. */
  chase: number;
  /** Your own crossbow. Only hunters have one. */
  crossbow?: number;
  /** Your own deer's hunger, from 1 (full) to 0. Absent for hunters and for deer that are out. */
  hunger?: number;
  /** How far through eating or another activity your deer is, 0 to 1. Absent when it is doing nothing. */
  progress?: number;
}

export function createHud() {
  let toastTimer = 0;
  let fedTimer = 0;

  return {
    /** Gets the screen ready for a new round. */
    show(): void {
      $('toast').hidden = true;
    },

    update({ timeLeft, armed, chase, crossbow, hunger, progress }: HudState): void {
      $('status').hidden = false;
      // During the chase the clock counts down the hunters' survival instead.
      write($('timer'), clock(chase > 0 ? chase : timeLeft));
      $('timer').classList.toggle('urgent', chase > 0 || timeLeft <= 30);
      // Deer only learn whether the danger remains, never how many bolts.
      const warning = chase > 0 ? 'The hunters are out of bolts!' : armed ? 'The hunters still have bolts' : '';
      write($('threat'), crossbow === undefined || chase > 0 ? warning : '');
      $('quiver').hidden = crossbow === undefined;
      if (crossbow !== undefined) {
        const pips = $('pips').children;
        for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('spent', i >= crossbow);
        $('quiver').setAttribute('aria-label', `${crossbow} bolts left`);
      }

      // The chase is about the hunters, so hunger no longer matters.
      const bar = $('hunger');
      bar.hidden = hunger === undefined || chase > 0;
      if (hunger !== undefined) {
        const percent = Math.round(hunger * 100);
        bar.dataset.level = hungerLevel(hunger);
        bar.setAttribute('aria-valuenow', String(percent));
        $('hunger-fill').style.width = `${percent}%`;
      }

      $('progress').hidden = progress === undefined || chase > 0;
      if (progress !== undefined) $('bar').style.width = `${Math.max(0, Math.min(progress, 1)) * 100}%`;
    },

    /** Flashes the hunger bar after a mushroom. */
    fed(): void {
      const bar = $('hunger');
      bar.dataset.fed = 'yes';
      clearTimeout(fedTimer);
      fedTimer = window.setTimeout(() => delete bar.dataset.fed, 700);
    },

    hide(): void {
      for (const id of ['status', 'progress', 'toast', 'quiver', 'hunger']) $(id).hidden = true;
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
