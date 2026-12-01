// The deer's goal: every deer has the same list of tasks, and the actions from
// all lists add up to a team total. Each action is an ordinary activity that
// computer deer also do, so doing one does not give you away by itself.
import { spotNear } from './game';
import type { Forest, Spot, SpotKind } from './layout';
import type { Mover } from './mover';

export const ROUND_SECONDS = 300;

/** How many times each activity is on a deer's list. */
const PLAN: [SpotKind, number][] = [
  ['berries', 3],
  ['meadow', 3],
  ['scratch', 3],
  ['pond', 2],
];
/** Actions on one deer's list. */
export const ACTIONS = PLAN.reduce((sum, [, need]) => sum + need, 0);
/**
 * Actions the team needs for each deer player. Lower than the list length, so
 * quicker deer can make up for those who are slower or caught.
 */
export const TEAM_PER_DEER = 8;
/** There is only one pond, so it may be used again. Other places count once. */
const REPEATABLE: SpotKind[] = ['pond'];
/** Extra room allowed at completion, in case another animal nudged you. */
const REACH = 1.6;

export interface Mission {
  kind: SpotKind;
  need: number;
  /** The map's spot numbers where this task has been done so far. */
  places: number[];
}

export function createMissions(): Mission[] {
  return PLAN.map(([kind, need]) => ({ kind, need, places: [] }));
}

export const isDone = (mission: Mission) => mission.places.length >= mission.need;

export const actionsDone = (missions: Mission[]) => missions.reduce((sum, m) => sum + m.places.length, 0);

/** The places where this task would still count. */
export function openSpots(forest: Forest, mission: Mission): Spot[] {
  if (isDone(mission)) return [];
  return forest.spots.filter(
    (spot, i) => spot.kind === mission.kind && (REPEATABLE.includes(spot.kind) || !mission.places.includes(i)),
  );
}

/**
 * Call after each simulation tick. Records and returns the task this deer
 * advanced on that tick, if any.
 */
export function completeMission(missions: Mission[], forest: Forest, mover: Mover): Mission | undefined {
  if (!mover.completed) return undefined;
  const spot = spotNear(forest, mover, REACH);
  if (!spot || spot.activity !== mover.completed) return undefined;
  const advanced = missions.find((m) => openSpots(forest, m).includes(spot));
  advanced?.places.push(forest.spots.indexOf(spot));
  return advanced;
}

/** The closest place where this task would still count, if any. */
export function nearestSpot(forest: Forest, mission: Mission, from: { x: number; z: number }): Spot | undefined {
  const distance = (spot: Spot) => Math.hypot(spot.x - from.x, spot.z - from.z) - spot.stand;
  return openSpots(forest, mission).sort((a, b) => distance(a) - distance(b))[0];
}
