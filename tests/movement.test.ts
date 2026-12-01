import { beforeAll, describe, expect, it } from 'vitest';
import { BODY, MOVE, TICK_RATE } from '../src/sim/constants';
import { SPAWN, type PropSpawn, type StaticBox, type Vec3 } from '../src/sim/map';
import { IDLE, Player, type Command } from '../src/sim/player';
import { createWorld, DEFAULT_LEVEL, initPhysics, type LevelData } from '../src/sim/world';

beforeAll(initPhysics);

const floor: StaticBox = { at: [0, -0.5, 0], size: [100, 1, 100], surface: 'carpet' };
/** A block in front of the player (towards -Z) whose near face is at z = -3. */
const block = (height: number, bottom = 0): StaticBox => ({
  at: [0, bottom + height / 2, -5],
  size: [4, height, 4],
  surface: 'concrete',
});

function setup(extra: StaticBox[] = [], spawn: Vec3 = [0, 0, 0], props: PropSpawn[] = []) {
  const level: LevelData = { statics: [floor, ...extra], props };
  return start(level, spawn);
}

function start(level: LevelData, spawn: Vec3) {
  const world = createWorld(level);
  const player = new Player(world, spawn);
  const run = (seconds: number, cmd: Partial<Command> = {}, each?: () => void) => {
    const ticks = Math.round(seconds * TICK_RATE);
    for (let i = 0; i < ticks; i++) {
      player.step({ ...IDLE, ...cmd, jump: i === 0 && Boolean(cmd.jump) });
      world.physics.step();
      each?.();
    }
  };
  run(0.5);
  return { world, player, run };
}

describe('standing and running', () => {
  it('rests on the floor without drifting', () => {
    const { player, run } = setup();
    run(3);
    expect(player.grounded).toBe(true);
    expect(player.position.y).toBeCloseTo(0, 1);
    expect(Math.hypot(player.position.x, player.position.z)).toBeLessThan(0.01);
  });

  it('reaches walk speed and run speed', () => {
    const { player, run } = setup();
    run(1.5, { forward: 1 });
    expect(player.speed).toBeCloseTo(MOVE.walkSpeed, 1);
    run(1.5, { forward: 1, run: true });
    expect(player.speed).toBeCloseTo(MOVE.runSpeed, 1);
    expect(player.position.z).toBeLessThan(-10);
  });

  it('is no faster diagonally', () => {
    const { player, run } = setup();
    run(1.5, { forward: 1, right: 1 });
    expect(player.speed).toBeCloseTo(MOVE.walkSpeed, 1);
  });

  it('follows the view direction', () => {
    const { player, run } = setup();
    run(1, { forward: 1, yaw: Math.PI / 2 });
    expect(player.position.x).toBeLessThan(-2);
    expect(Math.abs(player.position.z)).toBeLessThan(0.1);
  });

  it('stops quickly when keys are released', () => {
    const { player, run } = setup();
    run(1, { forward: 1 });
    run(1);
    expect(player.speed).toBe(0);
  });

  it('moves slowly while crouched', () => {
    const { player, run } = setup();
    run(1.5, { forward: 1, crouch: true });
    expect(player.speed).toBeCloseTo(MOVE.walkSpeed * MOVE.crouchSpeedFactor, 1);
  });
});

describe('jumping', () => {
  const peak = (crouch: boolean) => {
    const { player, run } = setup();
    let highest = 0;
    run(0.02, { jump: true });
    run(1.5, { crouch }, () => {
      highest = Math.max(highest, player.position.y);
    });
    return { highest, player };
  };
  const expected = MOVE.jumpSpeed ** 2 / (2 * MOVE.gravity);

  it('reaches the expected height and lands', () => {
    const { highest, player } = peak(false);
    expect(highest).toBeGreaterThan(expected - 0.08);
    expect(highest).toBeLessThan(expected + 0.08);
    expect(player.grounded).toBe(true);
    expect(player.position.y).toBeCloseTo(0, 1);
  });

  it('lifts the feet higher when crouching mid-air', () => {
    const { highest } = peak(true);
    expect(highest).toBeGreaterThan(expected + (BODY.standHeight - BODY.crouchHeight) - 0.1);
  });

  it('cannot jump again while airborne', () => {
    const { player, run } = setup();
    run(0.02, { jump: true });
    run(0.2);
    const falling = player.velocity.y;
    run(0.02, { jump: true });
    expect(player.velocity.y).toBeLessThan(falling);
  });

  it('keeps momentum in the air', () => {
    const { player, run } = setup();
    run(1.5, { forward: 1, run: true });
    run(0.02, { forward: 1, run: true, jump: true });
    run(0.4);
    expect(player.grounded).toBe(false);
    expect(player.speed).toBeGreaterThan(MOVE.runSpeed * 0.95);
  });

  const jumpOnto = (height: number, crouch: boolean) => {
    const { player, run } = setup([block(height)], [0, 0, -0.6]);
    run(0.2, { forward: 1 });
    run(0.02, { jump: true, forward: 1 });
    run(0.15, { forward: 1 });
    run(0.6, { forward: 1, crouch });
    run(0.8, { crouch });
    return player;
  };

  it('clears a desk-height ledge with a normal jump', () => {
    const player = jumpOnto(0.7, false);
    expect(player.position.y).toBeCloseTo(0.7, 1);
  });

  it('needs a crouch jump for a high ledge', () => {
    expect(jumpOnto(1.4, false).position.y).toBeLessThan(0.1);
    expect(jumpOnto(1.4, true).position.y).toBeCloseTo(1.4, 1);
  });

  it('stops rising at a ceiling', () => {
    const ceiling: StaticBox = { at: [0, 2.35, 0], size: [4, 0.5, 4], surface: 'concrete' };
    const { player, run } = setup([ceiling]);
    let highest = 0;
    run(0.02, { jump: true });
    run(1, {}, () => (highest = Math.max(highest, player.position.y + player.height)));
    expect(highest).toBeLessThanOrEqual(2.11);
    expect(player.grounded).toBe(true);
  });
});

describe('collisions', () => {
  it('cannot walk or run through a wall', () => {
    const { player, run } = setup([block(3)]);
    run(3, { forward: 1, run: true });
    expect(player.position.z).toBeGreaterThan(-3 + BODY.radius - 0.02);
    expect(player.speed).toBeLessThan(0.2);
  });

  it('slides along a wall hit at an angle', () => {
    const wall: StaticBox = { at: [0, 1.5, -3], size: [60, 3, 1], surface: 'wall' };
    const { player, run } = setup([wall]);
    run(2, { forward: 1, right: 1 });
    expect(player.position.x).toBeGreaterThan(4);
    expect(player.position.z).toBeGreaterThan(-2.5);
  });

  it('walks up a step but not up a tall block', () => {
    const low = setup([block(0.35)]);
    low.run(1, { forward: 1 });
    expect(low.player.position.y).toBeCloseTo(0.35, 1);

    const tall = setup([block(0.7)]);
    tall.run(1, { forward: 1 });
    expect(tall.player.position.y).toBeLessThan(0.1);
  });

  it('only passes a low opening when crouched', () => {
    const lintel = block(2, 1.15);
    const standing = setup([lintel]);
    standing.run(2, { forward: 1 });
    expect(standing.player.position.z).toBeGreaterThan(-3);

    const crouching = setup([lintel]);
    crouching.run(3, { forward: 1, crouch: true });
    expect(crouching.player.position.z).toBeLessThan(-4);

    // Releasing crouch under the obstacle must not push the player into it.
    crouching.run(0.5);
    expect(crouching.player.crouched).toBe(true);
    crouching.run(5, { forward: 1 });
    expect(crouching.player.crouched).toBe(false);
    expect(crouching.player.position.y).toBeCloseTo(0, 1);
  });

  it('pushes loose objects without lifting them off the floor', () => {
    const { world, run } = setup([], [0, 0, 0], [{ type: 'carton', at: [0, 0, -2] }]);
    let highest = 0;
    run(1.5, { forward: 1 }, () => (highest = Math.max(highest, world.props[0].body.translation().y)));
    expect(world.props[0].body.translation().z).toBeLessThan(-3);
    expect(highest).toBeLessThan(0.15);
  });

  it('is slowed more by heavy objects', () => {
    const distance = (type: 'smallCarton' | 'crate') => {
      const { player, run } = setup([], [0, 0, 0], [{ type, at: [0, 0, -1.5] }]);
      run(1.5, { forward: 1 });
      return -player.position.z;
    };
    expect(distance('crate')).toBeLessThan(distance('smallCarton') - 0.3);
  });

  it('can stand on a loose object', () => {
    const { player, run } = setup([], [0, 1, -2], [{ type: 'crate', at: [0, 0, -2] }]);
    run(1);
    expect(player.grounded).toBe(true);
    expect(player.position.y).toBeCloseTo(0.75, 1);
  });
});

describe('office map', () => {
  it('spawns the player standing on the floor', () => {
    const { player } = start(DEFAULT_LEVEL, SPAWN);
    expect(player.grounded).toBe(true);
    expect(player.position.y).toBeCloseTo(0, 1);
  });

  it('can climb the stairs to the mezzanine', () => {
    const { player, run } = start(DEFAULT_LEVEL, [-10, 0, -1.5]);
    run(2, { forward: 1 });
    expect(player.position.y).toBeCloseTo(2, 1);
    expect(player.position.z).toBeLessThan(-7);
  });

  it('can run up the ramp', () => {
    const { player, run } = start(DEFAULT_LEVEL, [-6, 0, -0.5]);
    run(2, { forward: 1 });
    expect(player.position.y).toBeCloseTo(2, 1);
    expect(player.position.z).toBeLessThan(-7);
  });

  it('stays on the ramp when running down it', () => {
    const { player, run } = start(DEFAULT_LEVEL, [-6, 2.05, -8]);
    let airborne = 0;
    run(1.2, { forward: 1, yaw: Math.PI, run: true }, () => {
      if (!player.grounded) airborne++;
    });
    expect(player.position.y).toBeCloseTo(0, 1);
    expect(airborne).toBeLessThan(5);
  });

  it('kicks the ball when running into it from the start point', () => {
    const { world, player, run } = start(DEFAULT_LEVEL, SPAWN);
    const ball = world.props.find((prop) => prop.spawn.type === 'ball')!;
    run(1.2, { forward: 1 });
    expect(ball.body.translation().z).toBeLessThan(2);
    expect(player.position.y).toBeLessThan(0.1);
  });

  it('keeps loose objects settled and inside the room', () => {
    const { world, run } = start(DEFAULT_LEVEL, SPAWN);
    run(4);
    for (const prop of world.props) {
      const now = prop.body.translation();
      const [x, y, z] = prop.spawn.at;
      expect(Math.hypot(now.x - x, now.y - y, now.z - z), prop.spawn.type).toBeLessThan(0.3);
    }
  });
});
