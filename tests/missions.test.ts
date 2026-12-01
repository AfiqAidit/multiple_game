import { describe, expect, it } from 'vitest';
import { steer } from '../src/forest/brain';
import { createGame, stepGame, useSpot, type Game } from '../src/forest/game';
import { POND, type Spot, type SpotKind } from '../src/forest/layout';
import {
  ACTIONS,
  actionsDone,
  completeMission,
  createMissions,
  isDone,
  nearestSpot,
  openSpots,
  ROUND_SECONDS,
  TEAM_PER_DEER,
  type Mission,
} from '../src/forest/missions';
import { headingTowards, STAND, turnBetween, type Intent } from '../src/forest/mover';

const DT = 1 / 60;

/** A game with only your own deer, standing at the east edge of the pond. */
function atPond(kinds: [SpotKind, number][] = [['pond', 1], ['meadow', 1]]) {
  const game = createGame({ roles: ['deer'] });
  const [deer] = game.seats;
  game.actors = [deer];
  Object.assign(deer.mover, { x: POND.x + POND.stand, z: POND.z, heading: 0 });
  const missions: Mission[] = kinds.map(([kind, need]) => ({ kind, need, places: [] }));

  const run = (seconds: number, intent: Intent = STAND) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      // A key press reaches only the first tick.
      stepGame(game, new Map([[deer, i === 0 ? intent : { ...intent, activity: undefined }]]), DT);
      completeMission(missions, game.forest, deer.mover);
    }
  };
  const use = () => ({ ...STAND, ...useSpot(game.forest, deer.mover) });
  /** Stands the deer at the edge of a place. */
  const goTo = (spot: Spot) => Object.assign(deer.mover, { x: spot.x + spot.stand, z: spot.z, speed: 0 });
  const done = () => actionsDone(missions);
  return { game, deer, missions, run, use, goTo, done };
}

describe('a mission list', () => {
  it('asks for three of each land task and two drinks', () => {
    expect(createMissions().map((m) => [m.kind, m.need])).toEqual([
      ['berries', 3], ['meadow', 3], ['scratch', 3], ['pond', 2],
    ]);
    expect(ACTIONS).toBe(11);
    expect(TEAM_PER_DEER).toBeLessThan(ACTIONS);
  });

  it('can be completed with the places on the map', () => {
    const { forest } = createGame({ roles: [] });
    for (const mission of createMissions()) {
      const places = forest.spots.filter((s) => s.kind === mission.kind).length;
      if (mission.kind !== 'pond') expect(places, mission.kind).toBeGreaterThanOrEqual(mission.need);
    }
  });
});

describe('doing a mission', () => {
  it('turns to face the spot first, as computer deer do', () => {
    const { deer, run, use } = atPond();
    run(0.1, use());
    expect(deer.mover.activity).toBeNull();
    run(1, STAND);
    expect(deer.mover.activity).toBe('drink');
    const wanted = headingTowards(POND.x - deer.mover.x, POND.z - deer.mover.z);
    expect(Math.abs(turnBetween(deer.mover.heading, wanted))).toBeLessThan(0.3);
  });

  it('counts only when the activity runs to the end', () => {
    const { run, use, done } = atPond();
    run(5, use());
    expect(done()).toBe(0);
    run(4);
    expect(done()).toBe(1);
  });

  it('does not count if you walk off halfway', () => {
    const { run, use, done } = atPond();
    run(4, use());
    run(0.5, { x: 1, z: 0, run: false });
    run(10);
    expect(done()).toBe(0);
  });

  it('does not count away from the right spot', () => {
    const { deer, run, done } = atPond();
    Object.assign(deer.mover, { x: 0, z: 18 });
    run(10, { ...STAND, activity: 'drink' });
    expect(done()).toBe(0);
  });

  it('lets the one pond be used twice', () => {
    const { run, use, done, missions } = atPond([['pond', 2]]);
    run(10, use());
    run(10, use());
    expect(done()).toBe(2);
    expect(isDone(missions[0])).toBe(true);
    run(10, use());
    expect(done()).toBe(2);
  });

  it('needs a different bush each time', () => {
    const { game, run, use, goTo, done, missions } = atPond([['berries', 3]]);
    const bushes = game.forest.spots.filter((s) => s.kind === 'berries');
    goTo(bushes[0]);
    run(10, use());
    run(10, use());
    expect(done()).toBe(1);
    expect(openSpots(game.forest, missions[0])).toEqual(bushes.slice(1));
    for (const bush of bushes.slice(1)) {
      goTo(bush);
      run(10, use());
    }
    expect(done()).toBe(3);
    expect(openSpots(game.forest, missions[0])).toEqual([]);
  });
});

describe('missions the host changes', () => {
  it('lists only the tasks asked for', () => {
    const list = createMissions({ berries: 5, meadow: 0, scratch: 1, pond: 0 });
    expect(list.map((m) => [m.kind, m.need])).toEqual([['berries', 5], ['scratch', 1]]);
  });

  it('goes round the places again when asked for more times than there are places', () => {
    const { game, run, use, goTo, done, missions } = atPond([['berries', 5]]);
    const bushes = game.forest.spots.filter((s) => s.kind === 'berries');
    for (const bush of bushes) {
      goTo(bush);
      run(10, use());
    }
    expect(openSpots(game.forest, missions[0])).toEqual(bushes);
    goTo(bushes[0]);
    run(10, use());
    // The same bush cannot count again until the others have had their turn.
    run(10, use());
    expect(done()).toBe(4);
    expect(openSpots(game.forest, missions[0])).toEqual(bushes.slice(1));
  });
});

/** Plays like a careful person: walks to the closest place that still counts and uses it. */
function pilot(game: Game, missions: Mission[]): Intent {
  const { mover } = game.seats[0];
  if (mover.activity || mover.pending) return STAND;
  const spots = missions.flatMap((m) => nearestSpot(game.forest, m, mover) ?? []);
  const gap = (s: Spot) => Math.hypot(s.x - mover.x, s.z - mover.z) - s.stand;
  const spot = spots.sort((a, b) => gap(a) - gap(b))[0];
  if (!spot) return STAND;
  const away = Math.atan2(mover.z - spot.z, mover.x - spot.x);
  const goal = { x: spot.x + Math.cos(away) * spot.stand, z: spot.z + Math.sin(away) * spot.stand };
  if (Math.hypot(goal.x - mover.x, goal.z - mover.z) < 0.7) return { ...STAND, ...useSpot(game.forest, mover) };
  return { ...steer(mover, goal, game.forest), run: false };
}

describe('missions among the herd', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('can be done at walking pace in the time (round %i)', (seed) => {
    const game = createGame({ roles: ['deer'], seed });
    const missions = createMissions();
    const [deer] = game.seats;
    let time = 0;
    let share = 0;
    while (time < ROUND_SECONDS && !missions.every(isDone)) {
      stepGame(game, new Map([[deer, pilot(game, missions)]]), DT);
      completeMission(missions, game.forest, deer.mover);
      time += DT;
      if (!share && actionsDone(missions) >= TEAM_PER_DEER) share = time;
    }
    expect(actionsDone(missions)).toBe(ACTIONS);
    // A fair share leaves plenty of time to act naturally and avoid hunters.
    const times = `share after ${share.toFixed(0)} s, all after ${time.toFixed(0)} s`;
    // The share fills a good part of the round, with time left to act naturally.
    expect(share, times).toBeGreaterThan(90);
    expect(ROUND_SECONDS - share, times).toBeGreaterThan(100);
    expect(time, times).toBeLessThan(ROUND_SECONDS);
  });
});
