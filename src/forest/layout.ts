// The forest map. Generated from a fixed seed so every player (and later the
// server) gets exactly the same trees, rocks and activity spots.

export const PLAY_RADIUS = 40;

export type SpotKind = 'pond' | 'berries' | 'meadow' | 'scratch';
export type Activity = 'graze' | 'drink' | 'rub' | 'look' | 'headbutt';

export interface Spot {
  kind: SpotKind;
  x: number;
  z: number;
  /** Distance from the centre at which a deer stands to use the spot. */
  stand: number;
  activity: Activity;
}

export interface Obstacle {
  x: number;
  z: number;
  /** How close a body can get. */
  radius: number;
  /** The solid part that stops a bolt, if any. */
  cover?: { radius: number; height: number };
}

export interface Placement {
  model: string;
  x: number;
  z: number;
  /** Height of the model in metres. */
  height: number;
  turn: number;
  /** How far to bury the base, in metres. */
  sink?: number;
  /** Scenery outside the playing area is drawn more cheaply. */
  outside?: boolean;
  /** A bush deer can eat from, drawn with berries on it. */
  berries?: boolean;
}

export interface Forest {
  spots: Spot[];
  /** The places where a mushroom can grow. Only some have one at a time. */
  mushrooms: { x: number; z: number }[];
  obstacles: Obstacle[];
  scenery: Placement[];
}

/** How many places can grow a mushroom, and the least distance between two of them. */
const MUSHROOM_PLACES = 24;
const MUSHROOM_GAP = 6;

export const POND: Spot = { kind: 'pond', x: -13, z: -9, stand: 6.6, activity: 'drink' };
export const POND_RADIUS = 5.6;

const SPOTS: Spot[] = [
  POND,
  { kind: 'berries', x: 17, z: -16, stand: 2.6, activity: 'graze' },
  { kind: 'berries', x: -22, z: 17, stand: 2.6, activity: 'graze' },
  { kind: 'berries', x: 24, z: 14, stand: 2.6, activity: 'graze' },
  { kind: 'meadow', x: 3, z: 3, stand: 3.5, activity: 'graze' },
  { kind: 'meadow', x: 4, z: -27, stand: 3, activity: 'graze' },
  { kind: 'meadow', x: 15, z: 25, stand: 3, activity: 'graze' },
  { kind: 'scratch', x: -29, z: -4, stand: 1.5, activity: 'rub' },
  { kind: 'scratch', x: 29, z: -3, stand: 1.5, activity: 'rub' },
  { kind: 'scratch', x: 2, z: 27, stand: 1.5, activity: 'rub' },
];

/** Open ground where the player's deer starts, so the first view is not blocked. */
export const START = { x: 0, z: 14, clear: 9 };

export function randomFrom(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function createForest(seed = 20261): Forest {
  const random = randomFrom(seed);
  const between = (low: number, high: number) => low + random() * (high - low);
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];

  const obstacles: Obstacle[] = [{ x: POND.x, z: POND.z, radius: POND_RADIUS }];
  const scenery: Placement[] = [];
  const place = (model: string, x: number, z: number, height: number, extra: Partial<Placement> = {}) =>
    scenery.push({ model, x, z, height, turn: between(0, Math.PI * 2), ...extra });

  /** A random point in a ring, with an even spread over its area. */
  const point = (inner: number, outer: number) => {
    const angle = between(0, Math.PI * 2);
    const radius = Math.sqrt(between(inner ** 2, outer ** 2));
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  };
  const clearOfSpots = (x: number, z: number, margin: number) =>
    SPOTS.every((spot) => Math.hypot(x - spot.x, z - spot.z) > spot.stand + margin);
  const clearOfObstacles = (x: number, z: number, gap: number) =>
    obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > o.radius + gap);

  /** Places several solid objects without crowding each other or the spots. */
  const scatter = (
    count: number,
    radius: number,
    gap: number,
    cover: Obstacle['cover'],
    add: (x: number, z: number) => void,
  ) => {
    for (let placed = 0, tries = 0; placed < count && tries < count * 60; tries++) {
      const { x, z } = point(5, PLAY_RADIUS - 1);
      const atStart = Math.hypot(x - START.x, z - START.z) < START.clear;
      if (atStart || !clearOfSpots(x, z, 2.5) || !clearOfObstacles(x, z, gap + radius)) continue;
      obstacles.push({ x, z, radius, cover });
      add(x, z);
      placed++;
    }
  };

  for (const spot of SPOTS) {
    if (spot.kind === 'scratch') {
      obstacles.push({ x: spot.x, z: spot.z, radius: 0.5, cover: { radius: 0.2, height: 4 } });
      place(pick(['DeadTree_2', 'DeadTree_6']), spot.x, spot.z, 5);
    }
    if (spot.kind === 'berries') {
      obstacles.push({ x: spot.x, z: spot.z, radius: 1.3 });
      // One thick clump, wide enough for a deer's nose to reach its leaves.
      place('Bush', spot.x, spot.z, 2, { sink: 0.2, berries: true });
      const start = between(0, Math.PI * 2);
      for (let i = 0; i < 5; i++) {
        const angle = start + (i / 5) * Math.PI * 2;
        const x = spot.x + Math.cos(angle) * 0.85;
        const z = spot.z + Math.sin(angle) * 0.85;
        place('Bush', x, z, between(1.25, 1.4), { sink: 0.2, berries: true });
      }
    }
    if (spot.kind === 'meadow') {
      for (let i = 0; i < 45; i++) {
        const radius = between(0, spot.stand + 1);
        const angle = between(0, Math.PI * 2);
        place(
          pick(['Flower_1_Clump', 'Flower_2_Clump']),
          spot.x + Math.cos(angle) * radius,
          spot.z + Math.sin(angle) * radius,
          between(0.25, 0.5),
        );
      }
    }
  }

  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + between(-0.08, 0.08);
    const radius = POND_RADIUS + between(-0.1, 0.35);
    // Leave gaps so the water's edge is visible from several sides.
    if (i % 3 !== 0)
      place(pick(['Rock_1', 'Rock_3', 'Rock_5']), POND.x + Math.cos(angle) * radius, POND.z + Math.sin(angle) * radius, between(0.45, 0.95), { sink: 0.12 });
  }

  scatter(26, 0.45, 2.6, { radius: 0.2, height: 5 }, (x, z) => place(pick(['BirchTree_1', 'BirchTree_2', 'BirchTree_3']), x, z, between(6.5, 8.5)));
  scatter(18, 0.6, 3.2, { radius: 0.3, height: 5 }, (x, z) => place(pick(['MapleTree_1', 'MapleTree_2', 'MapleTree_3']), x, z, between(6.5, 8.5)));
  scatter(24, 0.55, 2.4, { radius: 0.28, height: 5 }, (x, z) => place(pick(['PineTree_1', 'PineTree_3', 'PineTree_5']), x, z, between(6, 9.5)));
  scatter(16, 0.9, 2, { radius: 0.65, height: 0.85 }, (x, z) => place(pick(['Rock_1', 'Rock_3', 'Rock_5']), x, z, between(0.8, 1.7), { sink: 0.15 }));

  // Bushes and grass are soft cover: deer walk straight through them.
  for (let placed = 0; placed < 80; ) {
    const { x, z } = point(4, PLAY_RADIUS);
    if (!clearOfObstacles(x, z, 0.5)) continue;
    place(pick(['Bush', 'Bush_Large']), x, z, between(0.7, 1.5), { sink: 0.2 });
    placed++;
  }
  for (let placed = 0; placed < 1500; ) {
    const { x, z } = point(0, PLAY_RADIUS + 9);
    if (Math.hypot(x - POND.x, z - POND.z) < POND_RADIUS + 0.4) continue;
    place(pick(['Grass_Large', 'Grass_Small']), x, z, between(0.25, 0.6));
    placed++;
  }

  // A dense wall of trees marks the edge of the playing area.
  for (let i = 0; i < 190; i++) {
    const { x, z } = point(PLAY_RADIUS + 2.5, PLAY_RADIUS + 17);
    const model = pick(['PineTree_1', 'PineTree_3', 'PineTree_5', 'PineTree_1', 'BirchTree_2', 'MapleTree_2']);
    place(model, x, z, between(7, 11), { outside: true });
  }

  // Mushrooms have a generator of their own, so adding them leaves the trees where they were.
  const grow = randomFrom(seed + 1);
  const mushrooms: Forest['mushrooms'] = [];
  for (let tries = 0; mushrooms.length < MUSHROOM_PLACES && tries < 4000; tries++) {
    const angle = grow() * Math.PI * 2;
    const radius = Math.sqrt(4 ** 2 + grow() * ((PLAY_RADIUS - 4) ** 2 - 4 ** 2));
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const clear = clearOfObstacles(x, z, 1.4) && clearOfSpots(x, z, 1);
    const apart = mushrooms.every((m) => Math.hypot(m.x - x, m.z - z) > MUSHROOM_GAP);
    if (clear && apart) mushrooms.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
  }

  return { spots: SPOTS, mushrooms, obstacles, scenery };
}
