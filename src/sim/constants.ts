// Movement tuning. Values are expressed in Source engine units (1 unit = 1 inch)
// so they can be compared with Garry's Mod settings, then converted to metres.
// They are starting points chosen to feel similar, so adjust them after playtests.
export const UNIT = 0.0254;

export const TICK_RATE = 60;
export const TICK = 1 / TICK_RATE;

export const MOVE = {
  gravity: 600 * UNIT,
  jumpSpeed: 200 * UNIT,
  walkSpeed: 200 * UNIT,
  runSpeed: 320 * UNIT,
  crouchSpeedFactor: 0.34,

  groundAccelerate: 10,
  airAccelerate: 10,
  /** Caps how much speed can be added in one direction while airborne (allows air strafing). */
  airWishSpeedCap: 30 * UNIT,
  friction: 8,
  stopSpeed: 40 * UNIT,
  maxSpeed: 1000 * UNIT,

  stepHeight: 18 * UNIT,
  maxSlopeDegrees: 46,
  /** Heaviest an object can feel while being pushed, in kg. Lower makes pushing weaker. */
  pushMass: 12,
} as const;

export const BODY = {
  radius: 16 * UNIT,
  standHeight: 72 * UNIT,
  crouchHeight: 36 * UNIT,
  standEye: 64 * UNIT,
  crouchEye: 28 * UNIT,
} as const;
