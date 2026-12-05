// Teams: who goes where, and how a team's round is scored. The host picks how many
// teams there are, from 2 to 4.
import type { AnyGame } from './games';
import { shuffled } from './games/types';
import { MASCOTS } from './pets';

/** A team's place in `TEAMS`, from 0. */
export type Team = number;

/** How many teams the host can choose. */
export const TEAM_CHOICES = [2, 3, 4] as const;
export const MAX_TEAMS = 4;

export const TEAMS = [
  { name: 'Tigers', one: 'Tiger', colour: '#ff4e50', deep: '#b81e33', mascot: MASCOTS[0] },
  { name: 'Penguins', one: 'Penguin', colour: '#2e7bff', deep: '#1747b5', mascot: MASCOTS[1] },
  { name: 'Pandas', one: 'Panda', colour: '#1fb26a', deep: '#0e6e40', mascot: MASCOTS[2] },
  { name: 'Pigs', one: 'Pig', colour: '#f2579f', deep: '#a82a68', mascot: MASCOTS[3] },
] as const;

/** The team to put the next person in: a smallest one, chosen at random if several are level. */
export function smaller(counts: number[], random: () => number): Team {
  const least = Math.min(...counts);
  const level = counts.flatMap((n, team) => (n === least ? [team] : []));
  return level[Math.floor(random() * level.length)];
}

/** Deals everyone out at random into `count` teams that differ by at most one. */
export function deal(ids: number[], random: () => number, count = 2): Map<number, Team> {
  const teams = new Map<number, Team>();
  const start = Math.floor(random() * count);
  shuffled(ids, random).forEach((id, i) => teams.set(id, (i + start) % count));
  return teams;
}

/** The teams with the highest score. More than one means they are level. */
export function leaders(scores: number[]): Team[] {
  const best = Math.max(...scores);
  return scores.flatMap((score, team) => (score === best ? [team] : []));
}

/** The most one player can earn in a round, so one game cannot decide a match. */
export const ROUND_CAP = 200;

/** The most a player can earn in this game's round. The special round allows more. */
export const capOf = (game: AnyGame): number => game.special?.cap ?? ROUND_CAP;

/**
 * What a raw score is worth: 100 is a par result, and 200 the most. Cheaters' extras
 * are not counted. The special round doubles it, adds a bonus for a perfect run, and
 * has its own cap.
 */
export function points(game: AnyGame, raw: number): number {
  const count = Math.min(Math.max(raw, 0), game.max);
  const { multiplier, perfect } = game.special ?? { multiplier: 1, perfect: 0 };
  const extra = game.special && count >= game.max ? perfect : 0;
  return Math.min(capOf(game), Math.round((count / game.par) * 1000 * multiplier + extra * 10) / 10);
}

/**
 * A team's score for a round: the average of its players, not the total, so a
 * team with one more person is not at an advantage.
 */
export function teamScore(players: number[]): number {
  if (players.length === 0) return 0;
  return Math.round((players.reduce((sum, p) => sum + p, 0) / players.length) * 10) / 10;
}
