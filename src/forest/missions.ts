// The deer's goal: every deer has the same list of tasks, and the actions from
// all lists add up to a team total. Each action is an ordinary activity that
// computer deer also do, so doing one does not give you away by itself.
import { spotNear } from './game';
import type { Forest, Spot, SpotKind } from './layout';
import type { Mover } from './mover';

export const ROUND_SECONDS = 300;

/** How many times each activity is on every deer's list. */
export type Plan = Record<SpotKind, number>;

/** The order tasks are listed in. */
export const KINDS: SpotKind[] = ['berries', 'meadow', 'scratch', 'pond'];
export const DEFAULT_PLAN: Plan = { berries: 3, meadow: 3, scratch: 3, pond: 2 };
/** The most times one task can be asked for. */
export const MAX_TASK = 6;

export const planActions = (plan: Plan) => KINDS.reduce((sum, kind) => sum + plan[kind], 0);

/** Actions on one deer's list, unless the host changes the missions. */
export const ACTIONS = planActions(DEFAULT_PLAN);
/**
 * Actions the team needs for each deer player, unless the host changes it. Lower
 * than the list length, so quicker deer can make up for those who are slower or
 * caught.
 */
export const TEAM_PER_DEER = 8;
/** Extra room allowed at completion, in case another animal nudged you. */
const REACH = 1.6;

export interface Mission {
  kind: SpotKind;
  need: number;
  /** The map's spot numbers where this task has been done so far. */
  places: number[];
}

export function createMissions(plan: Plan = DEFAULT_PLAN): Mission[] {
  return KINDS.filter((kind) => plan[kind] > 0).map((kind) => ({ kind, need: plan[kind], places: [] }));
}

export const isDone = (mission: Mission) => mission.places.length >= mission.need;

export const actionsDone = (missions: Mission[]) => missions.reduce((sum, m) => sum + m.places.length, 0);

/**
 * The places where this task would still count: those used least so far. So each
 * place counts once before any counts twice, and a task asked for more often
 * than there are places goes round again.
 */
export function openSpots(forest: Forest, mission: Mission): Spot[] {
  if (isDone(mission)) return [];
  const spots = forest.spots.map((spot, index) => ({ spot, index })).filter(({ spot }) => spot.kind === mission.kind);
  const used = (index: number) => mission.places.filter((place) => place === index).length;
  const least = Math.min(...spots.map(({ index }) => used(index)));
  return spots.filter(({ index }) => used(index) === least).map(({ spot }) => spot);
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
