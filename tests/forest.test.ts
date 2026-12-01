import { describe, expect, it } from 'vitest';
import { createGame, NPC_DEER, spotNear, stepGame, useSpot, type Game } from '../src/forest/game';
import { createForest, PLAY_RADIUS, POND, POND_RADIUS, START } from '../src/forest/layout';
import { createMover, DEER, HUNTER, moveBody, STAND, type Intent, type Mover } from '../src/forest/mover';

const DT = 1 / 60;

function drive(mover: Mover, seconds: number, intent: Partial<Intent>, obstacles = createForest().obstacles) {
  for (let i = 0; i < seconds / DT; i++) moveBody(mover, { ...STAND, ...intent }, obstacles, DT);
}

describe('layout', () => {
  it('is identical every time', () => {
    expect(createForest()).toEqual(createForest());
  });

  it('keeps every activity spot reachable', () => {
    const { spots, obstacles } = createForest();
    for (const spot of spots) {
      let open = 0;
      for (let i = 0; i < 12; i++) {
        const x = spot.x + Math.cos((i / 12) * Math.PI * 2) * spot.stand;
        const z = spot.z + Math.sin((i / 12) * Math.PI * 2) * spot.stand;
        if (obstacles.every((o) => Math.hypot(x - o.x, z - o.z) >= o.radius + DEER.radius - 0.01)) open++;
      }
      expect(open, spot.kind).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('movement', () => {
  it('walks and runs at deer speeds', () => {
    const mover = createMover(DEER, 0, 0);
    drive(mover, 2, { z: -1 }, []);
    expect(mover.speed).toBeCloseTo(DEER.walk);
    drive(mover, 2, { z: -1, run: true }, []);
    expect(mover.speed).toBeCloseTo(DEER.run);
  });

  it('turns gradually', () => {
    const mover = createMover(DEER, 0, 0);
    drive(mover, 0.1, { z: 1 }, []);
    expect(Math.abs(mover.heading)).toBeLessThan(0.5);
    drive(mover, 2, { z: 1 }, []);
    expect(Math.abs(mover.heading)).toBeCloseTo(Math.PI, 1);
  });

  it('cannot walk into the pond', () => {
    const mover = createMover(DEER, POND.x + 10, POND.z);
    drive(mover, 8, { x: -1 });
    expect(Math.hypot(mover.x - POND.x, mover.z - POND.z)).toBeGreaterThanOrEqual(POND_RADIUS + DEER.radius - 0.01);
  });

  it.each([
    ['forwards', 0, -1],
    ['backwards', 0, 1],
    ['left', -1, 0],
    ['right', 1, 0],
  ])('moves %s while facing ahead, as the hunter does', (_name, x, z) => {
    const mover = createMover(HUNTER, 0, 0);
    drive(mover, 1, { x, z, face: 0 }, []);
    expect(mover.heading).toBe(0);
    expect(mover.x * x + mover.z * z).toBeGreaterThan(1.8);
    expect(Math.abs(mover.x * z - mover.z * x)).toBeLessThan(0.01);
  });

  it('stays inside the playing area', () => {
    const mover = createMover(DEER, 30, 0);
    drive(mover, 8, { x: 1, run: true }, []);
    expect(Math.hypot(mover.x, mover.z)).toBeLessThanOrEqual(PLAY_RADIUS);
  });

  it('performs an activity only while standing, and moving cancels it', () => {
    const mover = createMover(DEER, 0, 0);
    drive(mover, 0.1, { activity: 'graze' }, []);
    expect(mover.activity).toBe('graze');
    drive(mover, 0.1, { z: -1, activity: 'graze' }, []);
    expect(mover.activity).toBeNull();
  });

  it('ends an activity after its duration', () => {
    const mover = createMover(DEER, 0, 0);
    moveBody(mover, { ...STAND, activity: 'headbutt' }, [], DT);
    drive(mover, 1, {}, []);
    expect(mover.activity).toBeNull();
  });
});

describe('computer deer', () => {
  const simulate = (game: Game, seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds / DT; i++) {
      stepGame(game, new Map(), DT);
      each?.();
    }
  };

  it('moves around, uses spots and never ends up inside anything', () => {
    const game = createGame({ roles: [] });
    const deer = game.actors;
    expect(deer.length).toBe(NPC_DEER);
    const travelled = new Map(deer.map((a) => [a, 0]));
    const last = new Map(deer.map((a) => [a, { x: a.mover.x, z: a.mover.z }]));
    const used = new Set<string>();
    const visitors = new Set<unknown>();
    let worstOverlap = 0;

    simulate(game, 240, () => {
      for (const a of deer) {
        const before = last.get(a)!;
        travelled.set(a, travelled.get(a)! + Math.hypot(a.mover.x - before.x, a.mover.z - before.z));
        last.set(a, { x: a.mover.x, z: a.mover.z });
        const spot = a.mover.activity && spotNear(game.forest, a.mover);
        if (spot) {
          used.add(spot.kind);
          visitors.add(a);
        }
        for (const o of game.forest.obstacles) {
          const gap = Math.hypot(a.mover.x - o.x, a.mover.z - o.z) - o.radius - DEER.radius;
          worstOverlap = Math.max(worstOverlap, -gap);
        }
      }
    });

    expect(Math.min(...travelled.values())).toBeGreaterThan(40);
    expect([...used].sort()).toEqual(['berries', 'meadow', 'pond', 'scratch']);
    expect(visitors.size).toBeGreaterThan(NPC_DEER * 0.9);
    expect(worstOverlap).toBeLessThan(0.1);
  });

  it('stops to eat in the open, so a player doing the same does not stand out', () => {
    const game = createGame({ roles: [] });
    const ate = new Set<unknown>();
    simulate(game, 120, () => {
      for (const a of game.actors) {
        if (a.mover.activity === 'graze' && !spotNear(game.forest, a.mover)) ate.add(a);
      }
    });
    expect(ate.size).toBeGreaterThan(NPC_DEER * 0.75);
  });

  it('follows the player instead of the computer when controlled', () => {
    const game = createGame({ roles: ['deer'] });
    const [deer] = game.seats;
    Object.assign(deer.mover, { x: START.x, z: START.z, heading: 0 });
    for (let i = 0; i < 60; i++) stepGame(game, new Map([[deer, { x: 0, z: -1, run: false }]]), DT);
    expect(deer.mover.z).toBeLessThan(START.z - 0.8);
  });

  it('chooses the activity that matches the spot', () => {
    const { forest } = createGame({ roles: [] });
    expect(useSpot(forest, createMover(DEER, POND.x + POND.stand, POND.z))).toMatchObject({ activity: 'drink', look: POND });
    expect(useSpot(forest, createMover(DEER, 0, 18))).toEqual({ activity: 'graze' });
  });
});

describe('places in the herd', () => {
  it('gives every player a character matching their role', () => {
    const game = createGame({ roles: ['hunter', 'deer', 'deer', 'hunter'] });
    expect(game.seats.map((a) => (a.look === 'hunter' ? 'hunter' : 'deer'))).toEqual(['hunter', 'deer', 'deer', 'hunter']);
    expect(game.seats.every((a) => a.controlled)).toBe(true);
    expect(new Set(game.seats).size).toBe(4);
    expect(game.actors.filter((a) => !a.controlled)).toHaveLength(NPC_DEER);
  });

  it('puts player deer at different places in the herd each round', () => {
    const places = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const game = createGame({ roles: ['deer'], seed: seed * 7919 });
      places.add(game.actors.indexOf(game.seats[0]));
      const [{ mover }] = game.seats;
      expect(Math.hypot(mover.x - START.x, mover.z - START.z)).toBeGreaterThan(8);
    }
    expect(places.size).toBeGreaterThan(10);
  });
});
