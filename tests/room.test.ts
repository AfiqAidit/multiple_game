import { describe, expect, it } from 'vitest';
import { NPC_DEER, type Actor, type Game } from '../src/forest/game';
import { EAT_REACH, HUNGER_RATES, MEAL, MUSHROOMS_AT_ONCE, REGROW_SECONDS, ROUND_SECONDS } from '../src/forest/hunger';
import { EMPTY_ROOM_LIFE, Hub, MAX_MISSES, MISS_PAUSE } from '../src/net/hub';
import { cleanName, parseClientMessage, type ClientMessage, type ServerMessage } from '../src/net/protocol';
import { GRACE, MAX_HUNTERS, MAX_PLAYERS, Room, SNAPSHOT_EVERY } from '../src/net/room';
import { randomFrom } from '../src/forest/layout';
import { chooseHunters } from './support/choose';

const TICKS = 60;

function setup() {
  let tokens = 0;
  const hub = new Hub({ random: randomFrom(42), token: () => `token-${++tokens}` });

  /** A pretend browser that remembers everything it is told. */
  const browser = () => {
    const inbox: ServerMessage[] = [];
    // Copied through text, as it would be over the network.
    const connection = hub.connect({ send: (message) => inbox.push(JSON.parse(JSON.stringify(message))) });
    const last = <T extends ServerMessage['type']>(type: T) =>
      inbox.findLast((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
    const send = (m: ClientMessage) => connection.message(m);
    const you = () => last('joined')!.you;
    return { inbox, last, send, you, raw: connection.message, drop: connection.closed };
  };

  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * TICKS); i++) {
      each?.();
      hub.tick();
    }
  };

  /** A room with a host and some guests. */
  const party = (names: string[]) => {
    const players = names.map(() => browser());
    players[0].send({ type: 'create', name: names[0] });
    const code = players[0].last('joined')!.code;
    names.slice(1).forEach((name, i) => players[i + 1].send({ type: 'join', code, name }));
    return { code, players };
  };

  const room = (code: string) => hub.rooms.get(code)!;
  return { hub, browser, run, party, room };
}

describe('the lobby', () => {
  it('lets players join with the room code, in any letter case', () => {
    const { browser, party } = setup();
    const { code, players } = party(['Aina']);
    const guest = browser();
    guest.send({ type: 'join', code: code.toLowerCase(), name: 'Ben' });
    expect(code).toMatch(/^[A-Z2-9]{4}$/);
    expect(players[0].last('lobby')!.players.map((p) => p.name)).toEqual(['Aina', 'Ben']);
    expect(guest.last('lobby')!.host).toBe(players[0].last('joined')!.you);
  });

  it('refuses a wrong code', () => {
    const { browser } = setup();
    const guest = browser();
    guest.send({ type: 'join', code: 'ZZZZ', name: 'Ben' });
    expect(guest.last('error')).toMatchObject({ fatal: true });
  });

  it('tells apart players with the same name', () => {
    const { party } = setup();
    const { players } = party(['Sam', 'Sam', 'Sam']);
    expect(players[0].last('lobby')!.players.map((p) => p.name)).toEqual(['Sam', 'Sam 2', 'Sam 3']);
  });

  it('holds 20 players at most', () => {
    const { party, browser } = setup();
    const { code } = party(Array.from({ length: MAX_PLAYERS }, (_, i) => `P${i}`));
    const extra = browser();
    extra.send({ type: 'join', code, name: 'Late' });
    expect(extra.last('error')!.message).toMatch(/full/);
  });

  it('limits the number of hunters', () => {
    const { party } = setup();
    const { players } = party(Array.from({ length: 9 }, (_, i) => `P${i}`));
    chooseHunters(players[0], players.map((p) => p.you()));
    const hunters = players[0].last('lobby')!.players.filter((p) => p.role === 'hunter');
    expect(hunters).toHaveLength(MAX_HUNTERS);
    expect(players[0].last('error')).toMatchObject({ fatal: false });
  });

  it('needs at least one hunter', () => {
    const { party } = setup();
    const { players } = party(['A', 'B']);
    chooseHunters(players[0], []);
    players[0].send({ type: 'start' });
    expect(players[0].last('start')).toBeUndefined();
    expect(players[0].last('error')!.message).toMatch(/hunter/);
    chooseHunters(players[0], [players[1].you()]);
    players[0].send({ type: 'start' });
    expect(players[0].last('start')).toBeDefined();
  });

  it('lets only the host start, and only with a deer', () => {
    const { party } = setup();
    const { players } = party(['A', 'B']);
    players[1].send({ type: 'start' });
    expect(players[1].last('start')).toBeUndefined();
    chooseHunters(players[0], players.map((p) => p.you()));
    players[0].send({ type: 'start' });
    expect(players[0].last('start')).toBeUndefined();
    expect(players[0].last('error')!.message).toMatch(/deer/);
  });

  it('passes the host on when the host leaves', () => {
    const { party } = setup();
    const { players } = party(['A', 'B']);
    players[0].send({ type: 'leave' });
    expect(players[1].last('lobby')!.host).toBe(players[1].last('joined')!.you);
  });
});

describe('a round', () => {
  const started = (names = ['A', 'B', 'C']) => {
    const world = setup();
    const { code, players } = world.party(names);
    chooseHunters(players[0], [players.at(-1)!.you()]);
    players[0].send({ type: 'start' });
    return { ...world, code, players, deer: players.slice(0, -1), hunter: players.at(-1)! };
  };

  it('gives each player their own character and only deer a hunger bar', () => {
    const { deer, hunter, players } = started();
    const starts = players.map((p) => p.last('start')!);
    expect(new Set(starts.map((s) => s.you)).size).toBe(3);
    expect(starts[0].looks).toHaveLength(NPC_DEER + 3);
        expect(hunter.last('start')!.looks[hunter.last('start')!.you]).toBe('hunter');
    expect(deer[0].last('state')!.deer).toMatchObject({ hunger: 1, meals: 0 });
    expect(hunter.last('state')!.deer).toBeUndefined();
    // The mushrooms are in the forest for everyone to see.
    expect(deer[0].last('state')!.mushrooms).toHaveLength(MUSHROOMS_AT_ONCE);
    expect(hunter.last('state')!.mushrooms).toEqual(deer[0].last('state')!.mushrooms);
  });

  it('grows a mushroom for each deer player when there are many', () => {
    const { deer } = started(Array.from({ length: 13 }, (_, i) => `D${i}`));
    // 12 deer and one hunter.
    expect(deer).toHaveLength(12);
    expect(deer[0].last('state')!.mushrooms).toHaveLength(12);
  });

  it('never tells a hunter which deer are people', () => {
    const { hunter, run } = started();
    run(2);
    const start = hunter.last('start')!;
    const state = hunter.last('state')!;
    expect(Object.keys(start).sort()).toEqual(['looks', 'names', 'role', 'type', 'you']);
    // The only name sent is the hunter's own, over the hunter's character.
    expect(start.names.filter(Boolean)).toEqual(['C']);
    expect(start.names[start.you]).toBe('C');
    expect(Object.keys(state).sort()).toEqual([
      'actors', 'armed', 'chase', 'headStart', 'hunter', 'left', 'mushrooms', 'time', 'type',
    ]);
    expect(Object.keys(state.hunter!).sort()).toEqual(['bolts', 'down', 'reload']);
    expect(state.actors.every((a) => a.length === 5 && a.every((n) => typeof n === 'number'))).toBe(true);
  });

  it('names teammates for deer, and never names a deer for a hunter', () => {
    const { deer, hunter } = started(['A', 'B', 'C', 'H']);
    const named = (p: typeof hunter) => {
      const start = p.last('start')!;
      return { names: start.names.filter(Boolean), own: start.names[start.you] };
    };
    // A deer sees the hunter and the other two deer, but no name over its own character.
    expect(named(deer[0]).names.sort()).toEqual(['B', 'C', 'H']);
    expect(named(deer[0]).own).toBeNull();
    expect(named(deer[1]).names.sort()).toEqual(['A', 'C', 'H']);
    // The hunter sees only the hunters' names.
    expect(named(hunter).names).toEqual(['H']);
  });

  it('sends 20 updates a second', () => {
    const { deer, run } = started();
    const before = deer[0].inbox.length;
    run(1);
    expect(deer[0].inbox.length - before).toBe(TICKS / SNAPSHOT_EVERY);
  });

  it('moves the player who sends controls, and stops them if the controls stop', () => {
    const { deer, run } = started();
    const you = deer[0].last('start')!.you;
    const position = () => deer[1].last('state')!.actors[you];
    const [x0, z0] = position();
    // Alternate directions so that a tree cannot block the whole walk.
    run(0.5, () => deer[0].send({ type: 'input', x: 1, z: 0, run: false }));
    run(0.5, () => deer[0].send({ type: 'input', x: 0, z: 1, run: false }));
    const [x1, z1] = position();
    expect(Math.hypot(x1 - x0, z1 - z0)).toBeGreaterThan(0.5);
    run(2);
    expect(position()[3]).toBe(0);
  });

  it('does not let a deer strafe', () => {
    const { deer, run } = started();
    const you = deer[0].last('start')!.you;
    const heading = deer[0].last('state')!.actors[you][2];
    run(0.3, () => deer[0].send({ type: 'input', x: 1, z: 0, run: false, face: heading + 2 }));
    expect(deer[0].last('state')!.actors[you][2]).not.toBeCloseTo(heading + 2, 1);
  });

  it('ignores controls that are not valid', () => {
    const { deer, run } = started();
    deer[0].raw({ type: 'input', x: Number.NaN, z: 0 });
    deer[0].raw({ type: 'input', x: 'fast', z: 0 });
    deer[0].raw(null);
    deer[0].raw({ type: 'unknown' });
    run(0.5);
    const you = deer[0].last('start')!.you;
    expect(deer[0].last('state')!.actors[you].every(Number.isFinite)).toBe(true);
  });

  it('is lost by deer who never eat: they starve, and everyone returns to the lobby', () => {
    const { players, run } = started();
    run(ROUND_SECONDS);
    for (const p of players) {
      expect(p.last('end')).toMatchObject({ reason: 'caught', meals: 0 });
      expect(p.last('lobby')!.playing).toBe(false);
    }
    expect(players[0].last('end')!.results.map((r) => r.name)).toEqual(['A', 'B', 'C']);
    // About 91 seconds on a full bar, so the round ended long before the clock.
    expect(players[0].last('state')!.left).toBeGreaterThan(ROUND_SECONDS - 100);
  });

  it('can be played again', () => {
    const { players, run } = started();
    run(ROUND_SECONDS + 1);
    players[0].inbox.length = 0;
    players[0].send({ type: 'start' });
    expect(players[0].last('start')).toBeDefined();
  });

  it('makes a late joiner wait for the next round', () => {
    const { browser, code, run } = started();
    const late = browser();
    late.send({ type: 'join', code, name: 'Late' });
    run(0.5);
    expect(late.last('lobby')!.playing).toBe(true);
    expect(late.last('start')).toBeUndefined();
    expect(late.last('state')).toBeUndefined();
  });

  it('hands a dropped player back their deer and hunger', () => {
    const { deer, browser, code, run } = started();
    const before = deer[1].last('start')!;
    const { token } = deer[1].last('joined')!;
    deer[1].drop();
    run(3);
    const again = browser();
    again.send({ type: 'join', code, name: 'B', token });
    expect(again.last('start')).toEqual(before);
    run(0.2);
    expect(again.last('state')!.deer).toMatchObject({ meals: 0 });
    expect(deer[0].last('lobby')!.players).toHaveLength(3);
  });

  it('lets the computer steer the deer of a player who dropped', () => {
    const { deer, run } = started();
    const you = deer[1].last('start')!.you;
    const [x0, z0] = deer[0].last('state')!.actors[you];
    deer[1].drop();
    run(30);
    const [x1, z1] = deer[0].last('state')!.actors[you];
    expect(Math.hypot(x1 - x0, z1 - z0)).toBeGreaterThan(1);
  });

  it('does not starve the deer of a player who dropped', () => {
    const { deer, code, room, run } = started();
    const you = deer[1].last('start')!.you;
    deer[1].drop();
    type Seats = { round: { seats: { hunger: number; out: boolean }[] } };
    const { seats } = (room(code) as unknown as Seats).round;
    // The other deer is kept fed, so the round carries on while the dropped one waits.
    run(120, () => {
      seats[0].hunger = 1;
    });
    expect(seats[1].out).toBe(false);
    expect(seats[1].hunger).toBeGreaterThan(0.5);
    expect(deer[0].last('state')!.actors[you][4]).not.toBe(-1);
  });

  it('ends if every deer leaves', () => {
    const { deer, hunter, run } = started();
    for (const p of deer) p.send({ type: 'leave' });
    run(0.2);
    expect(hunter.last('end')).toMatchObject({ reason: 'abandoned' });
  });

  /** A deer and a hunter, with a way to look inside the round. */
  const pair = () => {
    const { party, run, room } = setup();
    const { code, players } = party(['A', 'H']);
    chooseHunters(players[0], [players[1].you()]);
    players[0].send({ type: 'start' });
    type Inside = {
      round: {
        game: Game;
        seats: { actor: Actor; hunger: number; meals: number; out: boolean }[];
        garden: { growing: number[] };
      };
    };
    const inside = (room(code) as unknown as Inside).round;
    return { players, run, ...inside };
  };
  const hold = { type: 'input', x: 0, z: 0, run: false } as const;

  it('feeds a deer that presses use beside a mushroom, once', () => {
    const { players, run, game, seats, garden } = pair();
    const [seat] = seats;
    const place = game.forest.mushrooms[garden.growing[0]];
    // Only your deer, so nothing nudges it.
    game.actors = [seat.actor];
    Object.assign(seat.actor.mover, { x: place.x + 0.8, z: place.z, speed: 0 });
    seat.hunger = 0.4;
    players[0].send({ ...hold, use: 'use' });
    run(4, () => players[0].send(hold));
    expect(seat.meals).toBe(1);
    const state = players[0].last('state')!;
    expect(state.deer!.meals).toBe(1);
    expect(state.deer!.hunger).toBeCloseTo(0.4 + MEAL - 4 * HUNGER_RATES[1], 1);
    // Gone for everyone, and not eaten a second time.
    expect(state.mushrooms).toHaveLength(MUSHROOMS_AT_ONCE - 1);
    expect(state.mushrooms.some(([x, z]) => Math.hypot(x - place.x, z - place.z) < 0.01)).toBe(false);
    run(2, () => players[0].send({ ...hold, use: 'use' }));
    expect(seat.meals).toBe(1);
  });

  it('tells hunters, and only hunters, where a mushroom was eaten', () => {
    const { players, run, game, seats, garden } = pair();
    const [seat] = seats;
    const place = game.forest.mushrooms[garden.growing[0]];
    game.actors = [seat.actor];
    Object.assign(seat.actor.mover, { x: place.x + 0.8, z: place.z, speed: 0 });
    players[0].send({ ...hold, use: 'use' });
    run(2, () => players[0].send(hold));
    const crunches = (p: (typeof players)[number]) => p.inbox.filter((m) => m.type === 'crunch');
    expect(crunches(players[0])).toHaveLength(0);
    expect(crunches(players[1])).toHaveLength(1);
    const [heard] = crunches(players[1]) as { x: number; z: number }[];
    expect(Math.hypot(heard.x - seat.actor.mover.x, heard.z - seat.actor.mover.z)).toBeLessThan(0.1);
  });

  it('does not feed a deer that only pretends to graze', () => {
    const { players, run, game, seats, garden } = pair();
    const [seat] = seats;
    const near = garden.growing.map((i) => game.forest.mushrooms[i]);
    // A place at least a few metres from every mushroom.
    const away = { x: 0, z: 14 };
    expect(near.every((m) => Math.hypot(m.x - away.x, m.z - away.z) > EAT_REACH + 2)).toBe(true);
    game.actors = [seat.actor];
    Object.assign(seat.actor.mover, { x: away.x, z: away.z, speed: 0 });
    seat.hunger = 0.5;
    players[0].send({ ...hold, use: 'use' });
    run(4, () => players[0].send(hold));
    expect(seat.meals).toBe(0);
    expect(players[0].last('state')!.deer!.hunger).toBeLessThan(0.5);
  });

  it('lets a mushroom grow back somewhere else after a while', () => {
    const { players, run, game, seats, garden } = pair();
    const [seat] = seats;
    const eaten = garden.growing[0];
    const place = game.forest.mushrooms[eaten];
    game.actors = [seat.actor];
    Object.assign(seat.actor.mover, { x: place.x + 0.8, z: place.z, speed: 0 });
    players[0].send({ ...hold, use: 'use' });
    run(4, () => players[0].send(hold));
    expect(garden.growing).toHaveLength(MUSHROOMS_AT_ONCE - 1);
    run(REGROW_SECONDS, () => players[0].send(hold));
    expect(garden.growing).toHaveLength(MUSHROOMS_AT_ONCE);
    expect(garden.growing).not.toContain(eaten);
  });

  it('never lets computer deer eat the mushrooms', () => {
    const { players, run } = pair();
    const before = players[0].last('state')!.mushrooms;
    run(60);
    expect(players[0].last('state')!.mushrooms).toEqual(before);
  });

  it('starves a deer whose bar empties, and tells everyone', () => {
    const { players, run, seats } = pair();
    seats[0].hunger = 0.01;
    run(1);
    expect(seats[0].out).toBe(true);
    for (const p of players) expect(p.inbox.some((m) => m.type === 'starved' && m.name === 'A')).toBe(true);
    expect(players[0].last('state')!.deer!.caught).toBe(true);
    run(4);
    expect(players[1].last('end')).toMatchObject({ reason: 'caught' });
  });

  it('is won by the deer who lasts until the clock runs out', () => {
    const { players, run, seats } = pair();
    run(ROUND_SECONDS - 1, () => {
      seats[0].hunger = 1;
    });
    expect(players[0].last('end')).toBeUndefined();
    run(2, () => {
      seats[0].hunger = 1;
    });
    expect(players[0].last('end')).toMatchObject({ reason: 'lasted' });
    expect(players[1].last('end')!.results.find((r) => r.name === 'A')!.points).toBeGreaterThan(0);
  });
});

describe('practising alone as a hunter', () => {
  it('runs a round with no deer players until the time is up', () => {
    const inbox: ServerMessage[] = [];
    const options = { random: randomFrom(3), token: () => 't', allowNoDeer: true, soloRole: 'hunter' as const };
    const room = new Room('SOLO', options);
    const id = room.join({ send: (message) => inbox.push(message) }, 'Solo')!;
    room.receive(id, { type: 'start' });
    for (let i = 0; i < 10 * TICKS; i++) room.tick();
    expect(room.playing).toBe(true);
  });
});

describe('the host password', () => {
  function locked() {
    let tokens = 0;
    const hub = new Hub({ random: randomFrom(8), token: () => `t${++tokens}`, password: 'secret-word' });
    const browser = () => {
      const inbox: ServerMessage[] = [];
      const connection = hub.connect({ send: (message) => inbox.push(JSON.parse(JSON.stringify(message))) });
      return { inbox, send: (m: ClientMessage) => connection.message(m), types: () => inbox.map((m) => m.type) };
    };
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * TICKS; i++) hub.tick();
    };
    return { hub, browser, run };
  }

  it('shows the host tools for the host code, typed as a room code', () => {
    const { hub, browser } = locked();
    const host = browser();
    // The room code box shows capitals, so the case does not matter.
    host.send({ type: 'join', code: 'SECRET-WORD', name: 'A' });
    expect(host.types()).toEqual(['unlocked']);
    expect(hub.rooms.size).toBe(0);
  });

  it('refuses to open a room without it', () => {
    const { hub, browser } = locked();
    for (const password of [undefined, 'guess']) {
      const stranger = browser();
      stranger.send({ type: 'create', name: 'A', password });
      expect(stranger.inbox.at(-1)).toEqual({ type: 'error', message: 'Wrong password.', fatal: true });
    }
    expect(hub.rooms.size).toBe(0);
    browser().send({ type: 'create', name: 'A', password: 'secret-word' });
    expect(hub.rooms.size).toBe(1);
  });

  it('is not needed to join a room', () => {
    const { hub, browser } = locked();
    browser().send({ type: 'create', name: 'A', password: 'secret-word' });
    const [code] = hub.rooms.keys();
    const guest = browser();
    guest.send({ type: 'join', code, name: 'B' });
    expect(guest.types()).toContain('joined');
  });

  it('pauses after many wrong guesses, then lets the host back in', () => {
    const { browser, run } = locked();
    for (let i = 0; i < MAX_MISSES; i++) browser().send({ type: 'join', code: `NO${i}`, name: 'G' });
    const host = browser();
    host.send({ type: 'join', code: 'SECRET-WORD', name: 'A' });
    expect(host.inbox.at(-1)).toMatchObject({ message: 'Too many wrong codes. Wait a minute.' });
    run(MISS_PAUSE + 1);
    const again = browser();
    again.send({ type: 'join', code: 'SECRET-WORD', name: 'A' });
    expect(again.types()).toEqual(['unlocked']);
  });
});

describe('room upkeep', () => {
  it('removes a player who dropped in the lobby after a grace period', () => {
    const { party, run } = setup();
    const { players } = party(['A', 'B']);
    players[1].drop();
    expect(players[0].last('lobby')!.players[1].connected).toBe(false);
    run(GRACE + 1);
    expect(players[0].last('lobby')!.players).toHaveLength(1);
  });

  it('closes a room that stays empty', () => {
    const { party, run, hub } = setup();
    const { players } = party(['A']);
    players[0].drop();
    run(EMPTY_ROOM_LIFE - 1);
    expect(hub.rooms.size).toBe(1);
    run(2);
    expect(hub.rooms.size).toBe(0);
  });

  it('ignores the still-here message', () => {
    const { party, run } = setup();
    const { players } = party(['A']);
    const before = players[0].inbox.length;
    players[0].raw({ type: 'ping' });
    run(1);
    expect(parseClientMessage({ type: 'ping' })).toEqual({ type: 'ping' });
    expect(players[0].inbox.length).toBe(before);
  });

  it('cleans up names', () => {
    expect(cleanName('  Nur\u0000‮   Aisyah  ')).toBe('Nur Aisyah');
    expect(cleanName('   ')).toBe('Player');
    expect([...cleanName('x'.repeat(50))]).toHaveLength(16);
  });

  it('limits movement to a normal step', () => {
    expect(parseClientMessage({ type: 'input', x: 100, z: -100, run: 'yes' })).toMatchObject({ x: 1, z: -1, run: false });
  });
});
