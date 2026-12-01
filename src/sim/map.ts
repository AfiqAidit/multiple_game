// Map data only. The physics world and the renderer both read it, so what you
// see is what you collide with. A future game server can load the same file.

export type Vec3 = [number, number, number];

export type Surface =
  | 'carpet'
  | 'wall'
  | 'accent'
  | 'wood'
  | 'darkwood'
  | 'concrete'
  | 'cardboard'
  | 'metal'
  | 'plastic'
  | 'fabric'
  | 'leaf'
  | 'ceramic'
  | 'screen'
  | 'ball';

export interface StaticBox {
  /** Centre of the box. */
  at: Vec3;
  size: Vec3;
  surface: Surface;
  /** Rotation around X in radians, used for ramps. */
  tiltX?: number;
}

export interface Part {
  shape: 'box' | 'cylinder' | 'ball';
  /** box: width, height, depth. cylinder: radius, height. ball: radius. */
  size: number[];
  offset: Vec3;
  surface: Surface;
}

export interface PropType {
  mass: number;
  parts: Part[];
}

export interface PropSpawn {
  type: keyof typeof PROPS;
  /** Position of the prop's origin, which sits at the bottom of the object. */
  at: Vec3;
  yaw?: number;
}

const box = (size: Vec3, offset: Vec3, surface: Surface): Part => ({ shape: 'box', size, offset, surface });
const cylinder = (radius: number, height: number, offset: Vec3, surface: Surface): Part => ({
  shape: 'cylinder',
  size: [radius, height],
  offset,
  surface,
});
const ball = (radius: number, offset: Vec3, surface: Surface): Part => ({ shape: 'ball', size: [radius], offset, surface });

const chairLegs: Part[] = [-0.2, 0.2].flatMap((x) =>
  [-0.2, 0.2].map((z) => box([0.06, 0.44, 0.06], [x, 0.22, z], 'metal')),
);

export const PROPS = {
  chair: {
    mass: 8,
    parts: [
      ...chairLegs,
      box([0.5, 0.08, 0.5], [0, 0.48, 0], 'fabric'),
      box([0.5, 0.52, 0.07], [0, 0.78, 0.215], 'fabric'),
    ],
  },
  carton: { mass: 5, parts: [box([0.55, 0.45, 0.55], [0, 0.225, 0], 'cardboard')] },
  smallCarton: { mass: 2, parts: [box([0.38, 0.3, 0.3], [0, 0.15, 0], 'cardboard')] },
  crate: { mass: 25, parts: [box([0.75, 0.75, 0.75], [0, 0.375, 0], 'wood')] },
  bin: { mass: 3, parts: [cylinder(0.2, 0.5, [0, 0.25, 0], 'metal')] },
  plant: {
    mass: 10,
    parts: [cylinder(0.25, 0.42, [0, 0.21, 0], 'ceramic'), ball(0.36, [0, 0.74, 0], 'leaf')],
  },
  mug: { mass: 0.4, parts: [cylinder(0.07, 0.16, [0, 0.08, 0], 'ceramic')] },
  monitor: {
    mass: 4,
    parts: [
      box([0.28, 0.03, 0.2], [0, 0.015, 0], 'plastic'),
      box([0.07, 0.2, 0.05], [0, 0.13, 0], 'plastic'),
      box([0.65, 0.4, 0.05], [0, 0.43, 0], 'screen'),
    ],
  },
  barrel: { mass: 18, parts: [cylinder(0.33, 0.95, [0, 0.475, 0], 'accent')] },
  ball: { mass: 0.6, parts: [ball(0.22, [0, 0.22, 0], 'ball')] },
} satisfies Record<string, PropType>;

export const SPAWN: Vec3 = [0, 0, 8];

const ROOM_X = 16;
const ROOM_Z = 13;
const WALL_H = 4.5;

const solid = (at: Vec3, size: Vec3, surface: Surface): StaticBox => ({ at, size, surface });
/** A box described by the height of its underside, which is easier for furniture. */
const standing = (x: number, bottom: number, z: number, size: Vec3, surface: Surface): StaticBox =>
  solid([x, bottom + size[1] / 2, z], size, surface);

function desk(x: number, z: number): StaticBox[] {
  const legs = [-0.8, 0.8].map((dx) => standing(x + dx, 0, z, [0.08, 0.68, 0.76], 'metal'));
  return [...legs, standing(x, 0.68, z, [1.8, 0.07, 0.9], 'darkwood')];
}

function stairs(x: number, startZ: number, count: number, rise: number, run: number): StaticBox[] {
  return Array.from({ length: count }, (_, i) =>
    standing(x, 0, startZ - run * (i + 0.5), [2.4, rise * (i + 1), run], 'concrete'),
  );
}

// Mezzanine: stairs go up on the left side, a ramp comes down beside them.
const DECK_HEIGHT = 2.0;
const DECK_FRONT = -7;
const STAIR_COUNT = 10;
const RAMP_RUN = 5;
const RAMP_THICKNESS = 0.2;
const rampAngle = Math.atan2(DECK_HEIGHT, RAMP_RUN);

const ramp: StaticBox = {
  at: [
    -6,
    DECK_HEIGHT / 2 - (RAMP_THICKNESS / 2) * Math.cos(rampAngle),
    DECK_FRONT + RAMP_RUN / 2 - (RAMP_THICKNESS / 2) * Math.sin(rampAngle),
  ],
  size: [2.4, RAMP_THICKNESS, Math.hypot(DECK_HEIGHT, RAMP_RUN)],
  surface: 'wood',
  tiltX: rampAngle,
};

export const STATICS: StaticBox[] = [
  // Floor and outer walls.
  solid([0, -0.5, 0], [ROOM_X * 2, 1, ROOM_Z * 2], 'carpet'),
  standing(0, 0, -ROOM_Z - 0.25, [ROOM_X * 2 + 1, WALL_H, 0.5], 'wall'),
  standing(0, 0, ROOM_Z + 0.25, [ROOM_X * 2 + 1, WALL_H, 0.5], 'wall'),
  standing(-ROOM_X - 0.25, 0, 0, [0.5, WALL_H, ROOM_Z * 2], 'accent'),
  standing(ROOM_X + 0.25, 0, 0, [0.5, WALL_H, ROOM_Z * 2], 'accent'),

  // Mezzanine across the back, with its access routes.
  standing(-6.5, DECK_HEIGHT - 0.2, (-ROOM_Z + DECK_FRONT) / 2, [11, 0.2, ROOM_Z + DECK_FRONT], 'wood'),
  ...[-11.8, -7.6, -4.4, -1.2].map((x) => standing(x, 0, DECK_FRONT - 0.15, [0.2, DECK_HEIGHT - 0.2, 0.2], 'metal')),
  ...stairs(-10, DECK_FRONT + STAIR_COUNT * 0.4, STAIR_COUNT, DECK_HEIGHT / STAIR_COUNT, 0.4),
  ramp,

  // Meeting room on the right: one doorway, plus a low hatch you must crouch through.
  standing(6, 0, -10.75, [0.2, 3, 4.5], 'wall'),
  standing(6, 0, -5.8, [0.2, 3, 2.6], 'wall'),
  standing(6, 1.15, -7.8, [0.2, 1.85, 1.4], 'wall'),
  standing(7.5, 0, -4.5, [3.2, 3, 0.2], 'wall'),
  standing(13.35, 0, -4.5, [5.3, 3, 0.2], 'wall'),
  standing(9.9, 2.3, -4.5, [1.6, 0.7, 0.2], 'wall'),
  standing(11, 0, -9, [4, 0.75, 1.6], 'darkwood'),

  // Desk rows.
  ...desk(2, 0),
  ...desk(3.82, 0),
  ...desk(2, 3.4),
  ...desk(3.82, 3.4),
  ...desk(9.5, 0),
  ...desk(11.32, 0),

  // Jump practice: the low block needs a jump, the high one needs a crouch jump.
  standing(-12.5, 0, 6, [2, 0.7, 2], 'concrete'),
  standing(-12.5, 0, 9, [2, 1.4, 2], 'concrete'),

  // Crawl space under a long platform.
  standing(-4.5, 1.15, 9.5, [3, 0.25, 3], 'darkwood'),
  standing(-6.05, 0, 9.5, [0.1, 1.4, 3], 'darkwood'),
  standing(-2.95, 0, 9.5, [0.1, 1.4, 3], 'darkwood'),

  // Shelving.
  standing(15.5, 0, 7, [0.8, 2.2, 4], 'darkwood'),
];

export const PROP_SPAWNS: PropSpawn[] = [
  { type: 'chair', at: [2, 0, 1.1] },
  { type: 'chair', at: [3.9, 0, 1.2], yaw: 0.4 },
  { type: 'chair', at: [2.1, 0, 4.5], yaw: -0.2 },
  { type: 'chair', at: [9.5, 0, 1.1], yaw: 0.9 },
  { type: 'chair', at: [11, 0, -7.5] },
  { type: 'chair', at: [9.8, 0, -10.5], yaw: Math.PI },
  { type: 'monitor', at: [2, 0.76, -0.1] },
  { type: 'monitor', at: [3.8, 0.76, 3.3] },
  { type: 'monitor', at: [9.5, 0.76, -0.1] },
  { type: 'mug', at: [2.6, 0.76, 0.2] },
  { type: 'mug', at: [11.6, 0.76, 0.1] },
  { type: 'mug', at: [10.2, 0.76, -9] },
  { type: 'crate', at: [-3, 0, 1] },
  { type: 'crate', at: [-3.05, 0.76, 1] },
  { type: 'crate', at: [-4, 0, 1.2], yaw: 0.3 },
  { type: 'carton', at: [-7.5, 0, 3] },
  { type: 'carton', at: [-7.5, 0.46, 3], yaw: 0.25 },
  { type: 'smallCarton', at: [-7.4, 0.92, 3] },
  { type: 'carton', at: [-8, 2, -11] },
  { type: 'smallCarton', at: [-3, 2, -10] },
  { type: 'barrel', at: [13, 0, 10] },
  { type: 'barrel', at: [12, 0, 11] },
  { type: 'plant', at: [-15, 0, -1] },
  { type: 'plant', at: [5.2, 0, -3.8] },
  { type: 'plant', at: [14.8, 0, -12] },
  { type: 'plant', at: [-1.8, 2, -12] },
  { type: 'bin', at: [5.4, 0, 0.6] },
  { type: 'bin', at: [12.8, 0, 0.3] },
  { type: 'ball', at: [0, 0, 3] },
];
