// Points across the rounds of one room, and whose turn it is to hunt.
import type { Role } from '../forest/game';
import { MAX_HUNTERS, type EndReason, type HunterSetting } from './protocol';

export const POINTS = {
  /** A deer, for each mission action finished. */
  mission: 1,
  /** A deer who was never shot. */
  escape: 3,
  /** A deer, for each hunter knocked down in the chase. */
  knockdown: 3,
  /** A hunter, for each deer player caught. */
  catch: 4,
  /** A hunter who was never knocked down. */
  standing: 3,
  /** Everyone on the winning side. */
  win: 5,
} as const;

/** Hunters for a group of this size when the host leaves the number automatic. */
export const autoHunters = (players: number) => (players >= 11 ? 3 : players >= 6 ? 2 : 1);

/** How many of `players` should hunt, always leaving at least one deer. */
export function hunterCount(setting: HunterSetting, players: number): number {
  return Math.max(0, Math.min(setting || autoHunters(players), MAX_HUNTERS, players - 1));
}

export function winnerOf(reason: EndReason): Role | null {
  if (reason === 'complete' || reason === 'hunted-down' || reason === 'hunters-left') return 'deer';
  if (reason === 'caught' || reason === 'survived' || reason === 'time') return 'hunter';
  return null;
}

export interface Performance {
  role: Role;
  missions: number;
  /** Shot, for a deer. Knocked down, for a hunter. */
  out: boolean;
  catches: number;
  knockdowns: number;
  /** Still taking part when the round ended. */
  present: boolean;
}

/** One player's points for a round. Those who left keep only what they did. */
export function roundPoints(p: Performance, winner: Role | null): number {
  const deer = p.role === 'deer';
  let points = deer
    ? p.missions * POINTS.mission + p.knockdowns * POINTS.knockdown
    : p.catches * POINTS.catch;
  if (!p.present) return points;
  if (!p.out) points += deer ? POINTS.escape : POINTS.standing;
  if (winner === p.role) points += POINTS.win;
  return points;
}

export interface Standing {
  points: number;
  /** Rounds played. */
  rounds: number;
  /** Rounds spent as a hunter. */
  hunted: number;
  /** Points from the latest round, or null if they did not play it. */
  last: number | null;
}

interface Entry extends Standing {
  /** Turns a late joiner is treated as having had, so they do not jump the queue. */
  credit: number;
  /** The latest round in which they hunted. */
  lastHunted: number;
}

const empty = (credit: number): Entry => ({ points: 0, rounds: 0, hunted: 0, last: null, credit, lastHunted: 0 });

/** Scores are kept by name, so someone who closes their tab can come back to theirs. */
export class Scoreboard {
  /** Rounds that have counted. */
  rounds = 0;
  private entries = new Map<string, Entry>();

  /** Adds a player. `present` names everyone else in the room. */
  add(name: string, present: string[]): void {
    if (this.entries.has(name)) return;
    const turns = present.flatMap((other) => {
      const entry = this.entries.get(other);
      return entry ? [entry.hunted + entry.credit] : [];
    });
    this.entries.set(name, empty(turns.length ? Math.min(...turns) : 0));
  }

  standing(name: string): Standing {
    const { points, rounds, hunted, last } = this.entries.get(name) ?? empty(0);
    return { points, rounds, hunted, last };
  }

  /** Players with a score who are no longer in the room. */
  away(present: string[]): (Standing & { name: string })[] {
    return [...this.entries.keys()]
      .filter((name) => !present.includes(name) && this.entries.get(name)!.rounds > 0)
      .map((name) => ({ name, ...this.standing(name) }));
  }

  /**
   * The next hunters: those who have had the fewest turns, then those who have
   * waited longest. `tiebreak` is a random number fixed for each player, so the
   * choice shown in the lobby is the choice that is made.
   */
  pickHunters(players: { name: string; tiebreak: number }[], count: number): Set<string> {
    const entry = (name: string) => this.entries.get(name) ?? empty(0);
    const queue = [...players].sort((a, b) => {
      const x = entry(a.name);
      const y = entry(b.name);
      return x.hunted + x.credit - (y.hunted + y.credit) || x.lastHunted - y.lastHunted || a.tiebreak - b.tiebreak;
    });
    return new Set(queue.slice(0, count).map((p) => p.name));
  }

  record(results: { name: string; role: Role; points: number }[]): void {
    this.rounds++;
    for (const entry of this.entries.values()) entry.last = null;
    for (const result of results) {
      this.add(result.name, []);
      const entry = this.entries.get(result.name)!;
      entry.points += result.points;
      entry.last = result.points;
      entry.rounds++;
      if (result.role === 'hunter') {
        entry.hunted++;
        entry.lastHunted = this.rounds;
      }
    }
  }

  /** Starts the competition again with these players. */
  reset(present: string[]): void {
    this.rounds = 0;
    this.entries = new Map(present.map((name) => [name, empty(0)]));
  }
}
