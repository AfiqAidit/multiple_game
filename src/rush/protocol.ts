// Messages between a browser and a rush room. Everything from a browser is checked
// before the room sees it.
import { GAME_IDS, isGame, isNormal, type GameId } from './games';
import { isChoice } from './pets';
import { TEAM_CHOICES, type Team } from './teams';

export const SOCKET_PATH = '/rush-ws';
export const CODE_LENGTH = 4;
export const NAME_LENGTH = 16;
export const ROUND_CHOICES = [4, 6, 8] as const;

/** A player plays on a phone or laptop. A screen shows the room, on a TV or projector. */
export type Kind = 'player' | 'screen';
export type Phase = 'lobby' | 'intro' | 'play' | 'score' | 'final';

export interface Settings {
  rounds: number;
  /** The games a match is drawn from. Never empty. */
  games: GameId[];
  /** How many teams there are, from 2 to 4. */
  teams: number;
  /** Whether a match has the special round, Trick Button. */
  surprise: boolean;
}

export type ClientMessage =
  | { type: 'create'; name: string; password?: string; kind: Kind }
  | { type: 'join'; name: string; code: string; token?: string; kind: Kind }
  | { type: 'leave' }
  /** The host changes one or both of the settings. */
  | { type: 'settings'; settings: Partial<Settings> }
  /** The host tries one game: a single round, for which one player is enough. */
  | { type: 'test'; game: GameId }
  | { type: 'shuffle' }
  /** The host puts a player in the other team. */
  | { type: 'move'; player: number }
  /** A player chooses their pet. */
  | { type: 'pet'; pet: number }
  /** A player waves at the big screen. */
  | { type: 'cheer' }
  | { type: 'start' }
  /** The host moves on: starts a game now, skips the scores, or leaves the results. */
  | { type: 'next' }
  /** A player's score so far, for the live bars on the big screen. */
  | { type: 'progress'; score: number }
  /** What the player did, to be scored by the room. Raw until the game checks it. */
  | { type: 'result'; input: unknown };

export interface RushPlayer {
  id: number;
  name: string;
  pet: number;
  team: Team;
  /** Connected, or only briefly away. */
  here: boolean;
  /** Taking part in this round. Latecomers wait for the next one. */
  playing: boolean;
  /** Points added up over the rounds so far. */
  total: number;
  submitted: boolean;
  /** Points for this round so far, 100 being a par result. */
  live: number;
}

export interface TeamState {
  /** Points added up over the rounds so far. */
  total: number;
  /** Points from the latest round, or null before the first. */
  last: number | null;
  /** The team's average so far in the round being played. */
  live: number;
}

export interface RoundResult {
  game: GameId;
  /** Each team's score for the round. */
  teams: number[];
  /** `raw` is the game's own count; `points` is what it is worth. */
  players: { id: number; points: number; raw: number }[];
  /** The best player of the round. */
  best: number | null;
}

export interface Final {
  /** The winning team, or null for a draw. */
  winner: Team | null;
  totals: number[];
  /** The players who earned the most. */
  mvps: { id: number; total: number }[];
}

export type ServerMessage =
  /** `addresses` are this computer's on the local network, told to screens only. */
  | { type: 'joined'; code: string; you: number; token: string; kind: Kind; addresses: string[] }
  | { type: 'unlocked' }
  /** Sent to screens only. */
  | { type: 'cheer'; player: number }
  | {
      type: 'state';
      phase: Phase;
      /** Whole seconds left in the phase. */
      left: number;
      /** Which round, counting from 1, and how many there are. */
      round: number;
      rounds: number;
      /** A single round the host is trying out, not part of a match. */
      test: boolean;
      game: GameId | null;
      /** Makes every phone build the same puzzle. */
      seed: number;
      host: number;
      settings: Settings;
      minPlayers: number;
      players: RushPlayer[];
      teams: TeamState[];
      result: RoundResult | null;
      final: Final | null;
    }
  | { type: 'error'; message: string; fatal: boolean };

export function cleanName(name: string): string {
  const printable = name.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
  return [...printable].slice(0, NAME_LENGTH).join('').trim() || 'Player';
}

const kindOf = (value: unknown): Kind => (value === 'screen' ? 'screen' : 'player');

/** The settings given, if each one is sensible and there is at least one. */
export function parseSettings(value: unknown): Partial<Settings> | null {
  if (typeof value !== 'object' || value === null) return null;
  const given = value as Record<string, unknown>;
  const settings: Partial<Settings> = {};
  if (given.rounds !== undefined) {
    if (!ROUND_CHOICES.some((n) => n === given.rounds)) return null;
    settings.rounds = given.rounds as number;
  }
  if (given.teams !== undefined) {
    if (!TEAM_CHOICES.some((n) => n === given.teams)) return null;
    settings.teams = given.teams as number;
  }
  if (given.surprise !== undefined) {
    if (typeof given.surprise !== 'boolean') return null;
    settings.surprise = given.surprise;
  }
  if (given.games !== undefined) {
    const { games } = given;
    if (!Array.isArray(games) || games.length === 0 || games.length > 64 || !games.every(isNormal)) return null;
    // Each once, in the usual order.
    settings.games = GAME_IDS.filter((id) => games.includes(id));
  }
  return Object.keys(settings).length > 0 ? settings : null;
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
        kind: 'screen',
      };
    case 'join':
      if (typeof m.name !== 'string' || typeof m.code !== 'string') return null;
      return {
        type: 'join',
        name: cleanName(m.name),
        // The host code arrives here too.
        code: m.code.trim().toUpperCase().slice(0, CODE_LENGTH),
        token: typeof m.token === 'string' ? m.token.slice(0, 64) : undefined,
        kind: kindOf(m.kind),
      };
    case 'leave':
    case 'shuffle':
    case 'start':
    case 'next':
    case 'cheer':
      return { type: m.type };
    case 'pet':
      return isChoice(m.pet) ? { type: 'pet', pet: m.pet } : null;
    case 'settings': {
      const settings = parseSettings(m.settings);
      return settings ? { type: 'settings', settings } : null;
    }
    case 'test':
      return isGame(m.game) ? { type: 'test', game: m.game } : null;
    case 'move':
      return Number.isInteger(m.player) ? { type: 'move', player: m.player as number } : null;
    case 'progress':
      return typeof m.score === 'number' && Number.isFinite(m.score) && m.score >= 0 && m.score <= 1000
        ? { type: 'progress', score: m.score }
        : null;
    case 'result':
      return { type: 'result', input: m.input };
    default:
      return null;
  }
}
