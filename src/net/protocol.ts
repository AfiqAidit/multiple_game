// Messages between a player's browser and the room running the round. Nothing
// sent to players says which deer are people, so looking at the network traffic
// does not help a hunter.
import type { Look, Role } from '../forest/game';
import type { Activity } from '../forest/layout';
import { KINDS, MAX_TASK, planActions, type Plan } from '../forest/missions';
import type { Standing } from './scores';

/** Path of the game connection on the web server. */
export const SOCKET_PATH = '/play';
export const NAME_LENGTH = 16;
export const CODE_LENGTH = 4;
/** Seconds between one hunter's shots. */
export const RELOAD = 2;
export const PASSWORD_LENGTH = 64;
export const MAX_HUNTERS = 6;

/** What the host decides about the next round. */
export interface Settings {
  /** Hunters chosen at random each round. 0 picks a number to suit the group. */
  hunters: number;
  /** How many times each task is on every deer's list. */
  plan: Plan;
  /** Actions the team needs for each deer player. */
  goal: number;
}

export type Use = 'use' | 'headbutt' | 'look';

export type ClientMessage =
  | { type: 'create'; name: string; password?: string }
  | { type: 'join'; code: string; name: string; token?: string }
  /** The host switches one player between hunter and deer. */
  | { type: 'pick'; player: number }
  /** The host goes back to a random choice of hunters, and draws again. */
  | { type: 'shuffle' }
  | { type: 'start' }
  | {
      type: 'input';
      /** Desired direction on the ground. */
      x: number;
      z: number;
      run: boolean;
      /** Where a hunter is looking. */
      face?: number;
      use?: Use;
    }
  | {
      type: 'shoot';
      yaw: number;
      pitch: number;
      /** The round time that was on screen when the shot was fired. */
      at: number;
    }
  | ({ type: 'settings' } & Settings)
  | { type: 'reset-scores' }
  /** Says "still here", so a web host does not put an idle lobby to sleep. */
  | { type: 'ping' }
  | { type: 'leave' };

export interface PlayerInfo extends Standing {
  id: number;
  name: string;
  /** The role in the next round, or the one being played. */
  role: Role;
  connected: boolean;
}

export const ACTIVITIES: (Activity | null)[] = [null, 'graze', 'drink', 'rub', 'look', 'headbutt'];

/** The activity number of a character that has been shot. */
export const DOWN = -1;

/** x, z, heading, speed, index into ACTIVITIES or DOWN. */
export type ActorState = [number, number, number, number, number];

export interface Result {
  name: string;
  role: Role;
  /** Mission actions a deer finished. */
  done: number;
  /** Whether a deer was shot, or a hunter knocked down. */
  caught: boolean;
  /** Deer players a hunter shot. */
  catches: number;
  /** Points earned this round. */
  points: number;
}

/**
 * How a round ended. Deer win with `complete`, `hunted-down` or `hunters-left`.
 * Hunters win with `caught`, `survived` or `time`. `out-of-bolts` ends a
 * practice round with no deer players. Nobody wins `abandoned`.
 */
export type EndReason =
  | 'complete'
  | 'hunted-down'
  | 'hunters-left'
  | 'caught'
  | 'survived'
  | 'time'
  | 'out-of-bolts'
  | 'abandoned';

export type Vector = [number, number, number];

export type ServerMessage =
  | { type: 'joined'; code: string; you: number; token: string; addresses: string[] }
  | {
      type: 'lobby';
      players: PlayerInfo[];
      host: number;
      playing: boolean;
      settings: Settings;
      /** Whether the host chose the hunters for the next round. */
      picked: boolean;
      /** Rounds that have counted towards the scores. */
      rounds: number;
      /** People with a score who are no longer in the room. */
      away: (Standing & { name: string })[];
    }
  | {
      type: 'start';
      looks: Look[];
      /** Which of the characters is yours. */
      you: number;
      role: Role;
      /** The deer's missions for this round. */
      plan: Plan;
      /** Names of the hunting players, by character. Deer are never named. */
      names: (string | null)[];
    }
  | {
      type: 'state';
      /** Seconds since the round began. */
      time: number;
      left: number;
      actors: ActorState[];
      team: { done: number; target: number };
      /**
       * Whether any hunter can still shoot. Deer are not told how many bolts are
       * left. Absent when no player is hunting.
       */
      armed?: boolean;
      /** Seconds hunters still have to survive the deer's charge, or 0 before it starts. */
      chase: number;
      /** Seconds until hunters may start shooting. */
      headStart: number;
      /** Only sent to deer: their own progress, as spot numbers for each task. */
      deer?: { places: number[][]; activityLeft: number; caught: boolean };
      /** Only sent to hunters: their own crossbow, and whether they were knocked down. */
      hunter?: { bolts: number; reload: number; down: boolean };
    }
  | {
      /** A deer player knocked a hunter down. */
      type: 'tackle';
      hunter: string;
      by: string;
      /** Where the hunter was struck. */
      at: Vector;
    }
  | {
      type: 'shot';
      /** Name of the hunter, and which character they are. */
      by: string;
      shooter: number;
      from: Vector;
      to: Vector;
      /** `deer` means a computer deer was shot. */
      outcome: 'caught' | 'deer' | 'miss';
      /** Who was caught. */
      victim?: string;
    }
  | {
      type: 'end';
      reason: EndReason;
      done: number;
      target: number;
      results: Result[];
    }
  | { type: 'unlocked' }
  | { type: 'error'; message: string; fatal: boolean };

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const clamp = (value: number) => Math.max(-1, Math.min(1, value));

const whole = (value: unknown, most: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most;

function parsePlan(value: unknown): Plan | null {
  if (typeof value !== 'object' || value === null) return null;
  const given = value as Record<string, unknown>;
  const plan = { berries: 0, meadow: 0, scratch: 0, pond: 0 };
  for (const kind of KINDS) {
    const times = given[kind];
    if (!whole(times, MAX_TASK)) return null;
    plan[kind] = times;
  }
  return planActions(plan) > 0 ? plan : null;
}

export function cleanName(name: string): string {
  const printable = name.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
  return [...printable].slice(0, NAME_LENGTH).join('').trim() || 'Player';
}

/** Checks an untrusted message from a browser. Returns null if it is not valid. */
export function parseClientMessage(data: unknown): ClientMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  switch (m.type) {
    case 'create':
      if (typeof m.name !== 'string') return null;
      return {
        type: 'create',
        name: cleanName(m.name),
        password: typeof m.password === 'string' ? m.password.slice(0, PASSWORD_LENGTH) : undefined,
      };
    case 'join':
      if (typeof m.name !== 'string' || typeof m.code !== 'string') return null;
      return {
        type: 'join',
        name: cleanName(m.name),
        // The host code arrives here too.
        code: m.code.trim().toUpperCase().slice(0, PASSWORD_LENGTH),
        token: typeof m.token === 'string' ? m.token.slice(0, 64) : undefined,
      };
    case 'pick':
      return Number.isInteger(m.player) ? { type: 'pick', player: m.player as number } : null;
    case 'start':
    case 'leave':
    case 'ping':
    case 'shuffle':
    case 'reset-scores':
      return { type: m.type };
    case 'settings': {
      const plan = parsePlan(m.plan);
      if (!plan || !whole(m.hunters, MAX_HUNTERS) || !Number.isInteger(m.goal)) return null;
      // The goal for each deer cannot be more than one deer's list.
      const goal = Math.max(1, Math.min(m.goal as number, planActions(plan)));
      return { type: 'settings', hunters: m.hunters, plan, goal };
    }
    case 'shoot':
      if (!finite(m.yaw) || !finite(m.pitch) || !finite(m.at)) return null;
      return { type: 'shoot', yaw: m.yaw, pitch: Math.max(-1.55, Math.min(1.55, m.pitch)), at: m.at };
    case 'input':
      if (!finite(m.x) || !finite(m.z)) return null;
      return {
        type: 'input',
        x: clamp(m.x),
        z: clamp(m.z),
        run: m.run === true,
        face: finite(m.face) ? m.face : undefined,
        use: m.use === 'use' || m.use === 'headbutt' || m.use === 'look' ? m.use : undefined,
      };
    default:
      return null;
  }
}
