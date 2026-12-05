// Shooting and winning, played through a room as the server would.
import { describe, expect, it } from 'vitest';
import type { Actor, Game } from '../src/forest/game';
import { randomFrom, START } from '../src/forest/layout';
import { ROUND_SECONDS } from '../src/forest/hunger';
import { EYE_HEIGHT } from '../src/forest/shooting';
import { DOWN, type ClientMessage, type ServerMessage } from '../src/net/protocol';
import {
  BOLTS,
  CHASE_SECONDS,
  END_DELAY,
  GRACE,
  HEAD_START,
  KNOCKBACK,
  MAX_REWIND,
  RELOAD,
  Room,
  type RoomOptions,
} from '../src/net/room';
import { NOTICE } from '../src/forest/flee';
import { FLEEING } from '../src/forest/mover';
import { chooseHunters } from './support/choose';

const TICKS = 60;

interface Seat {
  actor: Actor;
  hunger: number;
  meals: number;
  out: boolean;
}
interface Inside {
  round: { game: Game; seats: Seat[]; ticks: number };
}

/** A round in progress. The last `hunters` players hunt; the rest are deer. */
function hunt(deer = 2, hunters = 1, options: Partial<RoomOptions> = {}) {
  let tokens = 0;
  const room = new Room('HUNT', { random: randomFrom(11), token: () => `t${++tokens}`, headStart: 0, ...options });
  const players = Array.from({ length: deer + hunters }, (_, i) => {
    const inbox: ServerMessage[] = [];
    const client = { send: (m: ServerMessage) => inbox.push(JSON.parse(JSON.stringify(m)) as ServerMessage) };
    const id = room.join(client, i < deer ? `Deer ${i + 1}` : `Hunter ${i - deer + 1}`)!;
    const all = <T extends ServerMessage['type']>(type: T) =>
      inbox.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
    return {
      id,
      client,
      all,
      last: <T extends ServerMessage['type']>(type: T) => all(type).at(-1),
      send: (m: ClientMessage) => room.receive(id, m),
    };
  });
  chooseHunters(players[0], players.slice(deer).map((p) => p.id));
  players[0].send({ type: 'start' });

  const { game, seats } = (room as unknown as Inside).round;
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * TICKS); i++) room.tick();
  };
  const time = () => (room as unknown as Inside).round.ticks / TICKS;

  // Clear the stage: computer deer stand still far off to one side.
  const herd = game.actors.filter((a) => !seats.some((s) => s.actor === a));
  herd.forEach((a, i) => {
    Object.assign(a.mover, { x: 30, z: -15 + i, speed: 0 });
    a.brain.pause = 1000;
  });
  seats.forEach((s, i) => Object.assign(s.actor.mover, { x: -30, z: -10 + i * 3, speed: 0 }));

  /** Stands a deer side-on in the clearing, 7 m in front of the hunters. */
  const place = (actor: Actor, x = 0) => {
    Object.assign(actor.mover, { x, z: START.z - 7, heading: Math.PI / 2, speed: 0, activity: null, pending: null });
    actor.brain.pause = 1000;
  };
  for (const s of seats.slice(deer)) Object.assign(s.actor.mover, { x: 0, z: START.z });
  run(0.1);

  /** Fires from a hunter at the middle of a point on the ground. */
  const fire = (hunter = 0, x = 0, at = time()) => {
    const shooter = seats[deer + hunter].actor.mover;
    const dx = x - shooter.x;
    const dz = START.z - 7 - shooter.z;
    players[deer + hunter].send({
      type: 'shoot',
      yaw: Math.atan2(-dx, -dz),
      pitch: Math.atan2(0.95 - EYE_HEIGHT, Math.hypot(dx, dz)),
      at,
    });
    run(0.1);
  };

  return {
    room, game, seats, herd, run, time, place, fire,
    deer: players.slice(0, deer),
    hunters: players.slice(deer),
  };
}

describe('shooting', () => {
  it('spends a bolt on a computer deer, which falls', () => {
    const { herd, place, fire, game, hunters, run } = hunt();
    place(herd[0]);
    run(0.1);
    fire();
    expect(hunters[0].last('shot')).toMatchObject({ outcome: 'deer', by: 'Hunter 1' });
    expect(hunters[0].last('shot')!.victim).toBeUndefined();
    expect(hunters[0].last('state')!.hunter!.bolts).toBe(BOLTS - 1);
    expect(hunters[0].last('state')!.actors[game.actors.indexOf(herd[0])][4]).toBe(DOWN);
  });

  it('wastes the bolt of a hunter who hits a friend, who is not hurt', () => {
    const { seats, run, fire, hunters, game, room } = hunt(1, 2);
    const friend = seats[2];
    // The friend stands in the clearing, in the line of fire.
    Object.assign(friend.actor.mover, { x: 0, z: START.z - 7, speed: 0 });
    run(0.1);
    fire(0);
    const shot = hunters[0].last('shot')!;
    expect(shot).toMatchObject({ outcome: 'friend', by: 'Hunter 1', victim: 'Hunter 2' });
    expect(hunters[0].last('state')!.hunter!.bolts).toBe(BOLTS - 1);
    // The friend is still standing and can still shoot.
    expect(friend.actor.down).toBe(false);
    expect(friend.out).toBe(false);
    expect(hunters[1].last('shot')).toMatchObject({ outcome: 'friend', victim: 'Hunter 2' });
    expect(room.playing).toBe(true);
    expect(game.actors.filter((a) => a.look === 'hunter' && a.down)).toHaveLength(0);
  });

  it('never lets a hunter hit themselves', () => {
    const { fire, hunters } = hunt(1, 1);
    fire(0, 0);
    expect(hunters[0].last('shot')!.outcome).toBe('miss');
  });

  it('gives the bolt back for hitting a real player', () => {
    const { seats, place, fire, hunters, run } = hunt();
    place(seats[0].actor);
    run(0.1);
    fire();
    expect(hunters[0].last('shot')!.outcome).toBe('caught');
    expect(hunters[0].last('state')!.hunter!.bolts).toBe(BOLTS);
  });

  it('never tells a deer how many bolts are left', () => {
    const { fire, deer, hunters, run } = hunt();
    fire(0, -6);
    run(0.2);
    const state = deer[0].last('state')!;
    expect(state.armed).toBe(true);
    expect(state.hunter).toBeUndefined();
    expect(Object.keys(state).sort()).toEqual([
      'actors', 'armed', 'chase', 'deer', 'headStart', 'left', 'mushrooms', 'time', 'type',
    ]);
    expect(hunters[0].last('state')!.hunter!.bolts).toBe(BOLTS - 1);
  });

  it('catches a deer player and tells everyone who', () => {
    const { seats, place, fire, deer, hunters, run } = hunt();
    place(seats[0].actor);
    run(0.1);
    fire();
    for (const p of [...deer, ...hunters]) expect(p.last('shot')).toMatchObject({ outcome: 'caught', victim: 'Deer 1' });
    expect(deer[0].last('state')!.deer!.caught).toBe(true);
    expect(deer[1].last('state')!.deer!.caught).toBe(false);
  });

  it('wastes a bolt on a miss', () => {
    const { fire, hunters } = hunt();
    fire(0, -6);
    expect(hunters[0].last('shot')!.outcome).toBe('miss');
    expect(hunters[0].last('state')!.hunter!.bolts).toBe(BOLTS - 1);
  });

  it('needs time to reload', () => {
    const { fire, hunters, run } = hunt();
    fire();
    fire();
    expect(hunters[0].all('shot')).toHaveLength(1);
    run(RELOAD);
    fire();
    expect(hunters[0].all('shot')).toHaveLength(2);
  });

  it('waits for the head start', () => {
    const { fire, hunters, run } = hunt(2, 1, { headStart: HEAD_START });
    fire();
    expect(hunters[0].all('shot')).toHaveLength(0);
    expect(hunters[0].last('state')!.hunter!.bolts).toBe(BOLTS);
    run(HEAD_START);
    fire();
    expect(hunters[0].all('shot')).toHaveLength(1);
  });

  it('cannot be done by a deer', () => {
    const { deer, run } = hunt();
    deer[0].send({ type: 'shoot', yaw: 0, pitch: 0, at: 0 });
    run(0.2);
    expect(deer[0].all('shot')).toHaveLength(0);
  });

  it('passes over a deer that is already down', () => {
    const { herd, place, fire, hunters, run } = hunt();
    place(herd[0]);
    run(0.1);
    fire();
    run(RELOAD);
    fire();
    expect(hunters[0].last('shot')!.outcome).toBe('miss');
  });

  it('judges the shot by what the hunter saw a moment earlier', () => {
    const { herd, place, fire, hunters, time, run } = hunt();
    place(herd[0]);
    run(0.2);
    const seen = time();
    // It has moved away by the time the shot arrives.
    place(herd[0], 6);
    run(0.2);
    fire(0, 0, seen);
    expect(hunters[0].last('shot')!.outcome).toBe('deer');
  });

  it('does not look back further than the network could explain', () => {
    const { herd, place, fire, hunters, time, run } = hunt();
    place(herd[0]);
    run(0.2);
    const seen = time();
    place(herd[0], 6);
    run(MAX_REWIND + 0.5);
    fire(0, 0, seen);
    expect(hunters[0].last('shot')!.outcome).toBe('miss');
  });

  it('keeps a caught deer from moving or eating', () => {
    const { seats, place, fire, deer, run, game } = hunt();
    place(seats[0].actor);
    run(0.1);
    fire();
    const { x, z } = seats[0].actor.mover;
    deer[0].send({ type: 'input', x: 1, z: 0, run: true });
    run(0.5);
    expect(seats[0].actor.mover).toMatchObject({ x, z, speed: 0 });
    const mushroom = game.forest.mushrooms[0];
    Object.assign(seats[0].actor.mover, { x: mushroom.x, z: mushroom.z, activity: 'graze', activityLeft: 2 });
    seats[0].hunger = 0.4;
    run(0.2);
    expect(seats[0].meals).toBe(0);
    expect(seats[0].hunger).toBe(0.4);
  });

  it('keeps a caught player caught after reconnecting', () => {
    const { room, seats, place, fire, deer, run } = hunt();
    place(seats[0].actor);
    run(0.1);
    fire();
    const { token } = deer[0].last('joined')!;
    room.disconnect(deer[0].id, deer[0].client);
    room.join(deer[0].client, 'Deer 1', token);
    run(0.2);
    expect(deer[0].last('state')!.deer!.caught).toBe(true);
    expect(seats[0].actor.controlled).toBe(false);
  });
});

describe('winning', () => {
  it('goes to the hunters when every deer player is caught, after a short pause', () => {
    const { seats, place, fire, hunters, run, room } = hunt();
    place(seats[0].actor);
    run(0.1);
    fire();
    run(RELOAD);
    place(seats[1].actor);
    run(0.1);
    fire();
    expect(room.playing).toBe(true);
    run(END_DELAY);
    expect(hunters[0].last('end')).toMatchObject({ reason: 'caught' });
    expect(hunters[0].last('end')!.results).toMatchObject([
      { caught: true }, { caught: true }, { role: 'hunter', catches: 2 },
    ]);
  });

  it('shares nothing between hunters: each has five bolts', () => {
    const { fire, hunters, run, room } = hunt(2, 2);
    for (let i = 0; i < BOLTS; i++) {
      fire(0, -6);
      run(RELOAD);
    }
    expect(room.playing).toBe(true);
    expect(hunters[0].last('state')!.chase).toBe(0);
    expect(hunters[1].last('state')!.hunter!.bolts).toBe(BOLTS);
  });

  it('goes to the deer when every hunter has gone', () => {
    const { room, hunters, deer, run } = hunt();
    room.disconnect(hunters[0].id, hunters[0].client);
    run(GRACE - 1);
    expect(room.playing).toBe(true);
    run(2);
    expect(deer[0].last('end')!.reason).toBe('hunters-left');
  });

  it('goes to the deer when the clock runs out with one still standing', () => {
    const { seats, deer, hunters, run, room } = hunt();
    for (let second = 0; second < ROUND_SECONDS - 1; second++) {
      for (const seat of seats.slice(0, 2)) seat.hunger = 1;
      run(1);
    }
    expect(room.playing).toBe(true);
    for (const seat of seats.slice(0, 2)) seat.hunger = 1;
    run(2);
    expect(deer[0].last('end')).toMatchObject({ reason: 'lasted' });
    expect(hunters[0].last('end')!.reason).toBe('lasted');
  });

  it('goes to the hunters when the last deer starves', () => {
    const { seats, hunters, run } = hunt();
    seats[0].hunger = 0.01;
    run(0.5);
    seats[1].hunger = 0.01;
    run(END_DELAY + 1);
    expect(hunters[0].last('end')).toMatchObject({ reason: 'caught' });
    expect(hunters[0].last('end')!.results[2]).toMatchObject({ role: 'hunter', catches: 0 });
  });
});

describe('the chase', () => {
  /** A round in which every hunter has just wasted their last bolt. */
  function chase(deerCount = 2, hunterCount = 1) {
    const world = hunt(deerCount, hunterCount);
    for (let i = 0; i < BOLTS; i++) {
      for (let h = 0; h < hunterCount; h++) world.fire(h, -6);
      world.run(RELOAD);
    }
    const hunterActor = (h = 0) => world.seats[deerCount + h].actor;
    /** Puts a deer a short way behind a hunter, facing them. */
    const behind = (deer: number, gap: number, h = 0) => {
      const target = hunterActor(h).mover;
      Object.assign(world.seats[deer].actor.mover, { x: target.x, z: target.z + gap, heading: 0, speed: 0 });
    };
    return { ...world, hunterActor, behind };
  }

  it('starts when every bolt is gone, with one minute to survive', () => {
    const { room, deer, hunters, hunterActor } = chase();
    expect(room.playing).toBe(true);
    const state = deer[0].last('state')!;
    expect(state.armed).toBe(false);
    expect(state.chase).toBeGreaterThan(CHASE_SECONDS - RELOAD - 1);
    expect(hunters[0].last('state')!.chase).toBe(state.chase);
    expect(hunterActor().mover.species).toBe(FLEEING);
  });

  it('stops the hunger and takes the mushrooms away', () => {
    const { seats, deer, run } = chase();
    const before = seats[0].hunger;
    expect(deer[0].last('state')!.mushrooms).toEqual([]);
    run(20);
    expect(seats[0].hunger).toBe(before);
  });

  it('goes to hunters who survive it', () => {
    const { deer, run } = chase();
    run(CHASE_SECONDS);
    expect(deer[0].last('end')!.reason).toBe('survived');
  });

  it('lets a deer knock a hunter down with a headbutt up close', () => {
    const { deer, hunters, behind, run, hunterActor } = chase();
    behind(0, 1.8);
    deer[0].send({ type: 'input', x: 0, z: 0, run: false, use: 'headbutt' });
    run(0.1);
    expect(hunters[0].last('tackle')).toMatchObject({ type: 'tackle', hunter: 'Hunter 1', by: 'Deer 1' });
    // Thrown clear of the spot where they were struck.
    const [x, , z] = hunters[0].last('tackle')!.at;
    expect(Math.hypot(hunterActor().mover.x - x, hunterActor().mover.z - z)).toBeCloseTo(KNOCKBACK, 0);
    expect(hunterActor().down).toBe(true);
    expect(hunters[0].last('state')!.hunter!.down).toBe(true);
    run(END_DELAY);
    expect(deer[0].last('end')).toMatchObject({ reason: 'hunted-down' });
    expect(deer[0].last('end')!.results.at(-1)).toMatchObject({ role: 'hunter', caught: true });
  });

  it('lets a deer knock a hunter down by galloping into them', () => {
    const { deer, behind, run, hunterActor } = chase();
    behind(0, 5);
    for (let i = 0; i < 20; i++) {
      deer[0].send({ type: 'input', x: 0, z: -1, run: true });
      run(0.1);
    }
    expect(hunterActor().down).toBe(true);
  });

  it('is not done by walking into a hunter', () => {
    const { deer, behind, run, hunterActor } = chase();
    behind(0, 3);
    for (let i = 0; i < 30; i++) {
      deer[0].send({ type: 'input', x: 0, z: -1, run: false });
      run(0.1);
    }
    expect(hunterActor().down).toBe(false);
  });

  it('needs the deer to face the hunter', () => {
    const { deer, behind, run, seats, hunterActor } = chase();
    behind(0, 1.5);
    seats[0].actor.mover.heading = Math.PI;
    deer[0].send({ type: 'input', x: 0, z: 0, run: false, use: 'headbutt' });
    run(0.1);
    expect(hunterActor().down).toBe(false);
  });

  it('has no headbutt knockdowns before the bolts are gone', () => {
    const { deer, seats, run } = hunt();
    const target = seats[2].actor.mover;
    Object.assign(seats[0].actor.mover, { x: target.x, z: target.z + 1.5, heading: 0 });
    deer[0].send({ type: 'input', x: 0, z: 0, run: false, use: 'headbutt' });
    run(0.2);
    expect(seats[2].actor.down).toBe(false);
  });

  it('fells one hunter per charge', () => {
    const { deer, behind, run, hunterActor } = chase(2, 2);
    Object.assign(hunterActor(1).mover, { x: hunterActor(0).mover.x, z: hunterActor(0).mover.z });
    behind(0, 1.5, 0);
    deer[0].send({ type: 'input', x: 0, z: 0, run: false, use: 'headbutt' });
    run(0.1);
    expect([hunterActor(0).down, hunterActor(1).down].filter(Boolean)).toHaveLength(1);
  });

  it('lasts until every hunter is down', () => {
    const { room, deer, behind, run, hunterActor } = chase(2, 2);
    Object.assign(hunterActor(1).mover, { x: -6 });
    behind(0, 1.5, 0);
    deer[0].send({ type: 'input', x: 0, z: 0, run: false, use: 'headbutt' });
    run(END_DELAY + 1);
    expect(room.playing).toBe(true);
    behind(1, 1.5, 1);
    deer[1].send({ type: 'input', x: 0, z: 0, run: false, use: 'headbutt' });
    run(END_DELAY + 0.2);
    expect(deer[0].last('end')!.reason).toBe('hunted-down');
  });

  it('does not let caught deer take part', () => {
    const world = hunt();
    world.place(world.seats[0].actor);
    world.run(0.1);
    world.fire();
    world.run(RELOAD);
    for (let i = 0; i < BOLTS; i++) {
      world.fire(0, -6);
      world.run(RELOAD);
    }
    const target = world.seats[2].actor.mover;
    Object.assign(world.seats[0].actor.mover, { x: target.x, z: target.z + 1.5, heading: 0 });
    world.deer[0].send({ type: 'input', x: 0, z: 0, run: false, use: 'headbutt' });
    world.run(0.2);
    expect(world.seats[2].actor.down).toBe(false);
  });
});

describe('practising the chase', () => {
  function practice() {
    const inbox: ServerMessage[] = [];
    const room = new Room('LEARN', {
      random: randomFrom(4),
      token: () => 't',
      npcHunters: 1,
      allowNoHunter: true,
      headStart: 0,
      chasePractice: true,
      soloRole: 'deer',
    });
    const id = room.join({ send: (m) => inbox.push(JSON.parse(JSON.stringify(m)) as ServerMessage) }, 'Learner')!;
    room.receive(id, { type: 'start' });
    const round = (room as unknown as Inside).round;
    const deer = round.seats[0].actor;
    const hunter = round.game.actors.find((a) => a.look === 'hunter')!;
    const last = <T extends ServerMessage['type']>(type: T) =>
      inbox.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type).at(-1);
    /** Gallops at the hunter for a while, as a player would. */
    const charge = (seconds: number) => {
      for (let i = 0; i < seconds * TICKS && room.playing; i++) {
        const x = hunter.mover.x - deer.mover.x;
        const z = hunter.mover.z - deer.mover.z;
        const length = Math.hypot(x, z) || 1;
        if (!hunter.down && i % 6 === 0) {
          room.receive(id, { type: 'input', x: x / length, z: z / length, run: true });
        }
        room.tick();
      }
    };
    return { room, deer, hunter, last, charge };
  }

  it('starts in the chase with a hunter close ahead', () => {
    const { last, deer, hunter } = practice();
    expect(last('state')!.chase).toBeGreaterThan(CHASE_SECONDS - 1);
    expect(Math.hypot(hunter.mover.x - deer.mover.x, hunter.mover.z - deer.mover.z)).toBeLessThan(10);
  });

  it('has a hunter who runs away', () => {
    const { room, deer, hunter } = practice();
    const gap = () => Math.hypot(hunter.mover.x - deer.mover.x, hunter.mover.z - deer.mover.z);
    const before = gap();
    for (let i = 0; i < 2 * TICKS; i++) room.tick();
    // It backs off until the deer is out of its notice range, then stops.
    expect(gap()).toBeGreaterThan(before + 1.5);
    expect(gap()).toBeGreaterThanOrEqual(NOTICE - 0.5);
  });

  it('can be won by galloping the hunter down', () => {
    const { last, hunter, charge } = practice();
    charge(CHASE_SECONDS);
    expect(hunter.down).toBe(true);
    expect(last('tackle')).toMatchObject({ hunter: 'the hunter', by: 'Learner' });
    expect(last('end')!.reason).toBe('hunted-down');
  });

  it('is lost if the learner does nothing', () => {
    const { room, last } = practice();
    for (let i = 0; i < (CHASE_SECONDS + 1) * TICKS; i++) room.tick();
    expect(last('end')!.reason).toBe('survived');
  });
});
