// Messages between a browser and an imposter room. Everything from a browser is
// checked before the room sees it.
export const SOCKET_PATH = '/imposter-ws';
export const CODE_LENGTH = 4;
export const NAME_LENGTH = 16;
export const WORD_LENGTH = 24;
export const MAX_IMPOSTERS = 3;

export type Phase = 'clues' | 'discuss' | 'vote' | 'guess' | 'reveal';
export type Outcome = 'caught' | 'guessed' | 'escaped' | 'framed' | 'abandoned';

export interface Settings {
  /** 0 lets the game decide from the number of players. */
  imposters: number;
  /** A category name, or empty for a different one each round. */
  category: string;
}

export type ClientMessage =
  | { type: 'create'; name: string; password?: string }
  | { type: 'join'; name: string; code: string; token?: string }
  | { type: 'leave' }
  | { type: 'settings'; settings: Settings }
  | { type: 'start' }
  /** The host moves the round on: skips a turn, a wait or the results. */
  | { type: 'next' }
  | { type: 'reset-scores' }
  | { type: 'clue'; word: string }
  | { type: 'vote'; player: number }
  | { type: 'guess'; word: string };

export interface LobbyPlayer {
  id: number;
  name: string;
  connected: boolean;
  points: number;
  /** Points from the latest round, or null if they did not play it. */
  last: number | null;
}

export interface Result {
  outcome: Outcome;
  winner: 'crew' | 'imposters' | null;
  word: string;
  imposters: number[];
  /** Who voted for whom. */
  votes: { voter: number; target: number }[];
  guess: string | null;
  points: { id: number; points: number }[];
}

export interface RoundPlayer {
  id: number;
  name: string;
  /** Still taking part: connected, or only briefly away. */
  here: boolean;
}

export type ServerMessage =
  /** `addresses` are the host computer's on the local network, for inviting phones. */
  | { type: 'joined'; code: string; you: number; token: string; addresses: string[] }
  | { type: 'unlocked' }
  | {
      type: 'lobby';
      players: LobbyPlayer[];
      host: number;
      playing: boolean;
      settings: Settings;
      categories: string[];
      rounds: number;
      minPlayers: number;
    }
  | {
      type: 'state';
      phase: Phase;
      /** Whole seconds left in this phase, or in this player's turn. */
      left: number;
      category: string;
      /** The secret word. Null for the imposter and for onlookers. */
      word: string | null;
      role: 'crew' | 'imposter' | 'watching';
      /** Other imposters, shown only to an imposter. */
      partners: number[];
      players: RoundPlayer[];
      /** Whose turn it is to give a clue. */
      turn: number | null;
      /** Clues so far, in the order given. A null word was skipped. */
      clues: { id: number; word: string | null }[];
      /** Who has voted so far, without saying for whom. */
      voted: number[];
      myVote: number | null;
      /** The player the group chose, once the vote is counted. */
      accused: number | null;
      result: Result | null;
    }
  | { type: 'error'; message: string; fatal: boolean };

const whole = (value: unknown, most: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most;

export function cleanName(name: string): string {
  const printable = name.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
  return [...printable].slice(0, NAME_LENGTH).join('').trim() || 'Player';
}

function cleanWord(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const printable = text.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
  return [...printable].slice(0, WORD_LENGTH).join('').trim();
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
        password: typeof m.password === 'string' ? m.password.slice(0, CODE_LENGTH) : undefined,
      };
    case 'join':
      if (typeof m.name !== 'string' || typeof m.code !== 'string') return null;
      return {
        type: 'join',
        name: cleanName(m.name),
        // The host code arrives here too.
        code: m.code.trim().toUpperCase().slice(0, CODE_LENGTH),
        token: typeof m.token === 'string' ? m.token.slice(0, 64) : undefined,
      };
    case 'leave':
    case 'start':
    case 'next':
    case 'reset-scores':
      return { type: m.type };
    case 'settings': {
      const s = m.settings as Record<string, unknown> | null;
      if (typeof s !== 'object' || s === null) return null;
      if (!whole(s.imposters, MAX_IMPOSTERS) || typeof s.category !== 'string') return null;
      return { type: 'settings', settings: { imposters: s.imposters, category: s.category.slice(0, 40) } };
    }
    case 'clue':
    case 'guess': {
      const word = cleanWord(m.word);
      return word === null ? null : { type: m.type, word };
    }
    case 'vote':
      return Number.isInteger(m.player) ? { type: 'vote', player: m.player as number } : null;
    default:
      return null;
  }
}
