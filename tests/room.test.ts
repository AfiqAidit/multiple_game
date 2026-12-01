import { describe, expect, it } from 'vitest';
import { NPC_DEER, type Actor, type Game } from '../src/forest/game';
import { ROUND_SECONDS, type Mission } from '../src/forest/missions';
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

  it('gives each player their own character and only deer a mission list', () => {
    const { deer, hunter, players } = started();
    const starts = players.map((p) => p.last('start')!);
    expect(new Set(starts.map((s) => s.you)).size).toBe(3);
    expect(starts[0].looks).toHaveLength(NPC_DEER + 3);
        expect(hunter.last('start')!.looks[hunter.last('start')!.you]).toBe('hunter');
    expect(deer[0].last('state')!.deer!.places).toEqual([[], [], [], []]);
    expect(hunter.last('state')!.deer).toBeUndefined();
    expect(deer[0].last('state')!.team).toEqual({ done: 0, target: 16 });
  });

  it('never tells a hunter which deer are people', () => {
    const { hunter, run } = started();
    run(2);
    const start = hunter.last('start')!;
    const state = hunter.last('state')!;
    expect(Object.keys(start).sort()).toEqual(['looks', 'names', 'plan', 'role', 'type', 'you']);
    // The only name sent is the hunter's own, over the hunter's character.
    expect(start.names.filter(Boolean)).toEqual(['C']);
    expect(start.names[start.you]).toBe('C');
    expect(Object.keys(state).sort()).toEqual([
      'actors', 'armed', 'chase', 'headStart', 'hunter', 'left', 'team', 'time', 'type',
    ]);
    expect(Object.keys(state.hunter!).sort()).toEqual(['bolts', 'down', 'reload']);
    expect(state.actors.every((a) => a.length === 5 && a.every((n) => typeof n === 'number'))).toBe(true);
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

  it('is lost when time runs out, and returns everyone to the lobby', () => {
    const { players, run } = started();
    run(ROUND_SECONDS + 1);
    for (const p of players) {
      expect(p.last('end')).toMatchObject({ reason: 'time', done: 0, target: 16 });
      expect(p.last('lobby')!.playing).toBe(false);
    }
    expect(players[0].last('end')!.results.map((r) => r.name)).toEqual(['A', 'B', 'C']);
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

  it('hands a dropped player back their deer and missions', () => {
    const { deer, browser, code, run } = started();
    const before = deer[1].last('start')!;
    const { token } = deer[1].last('joined')!;
    deer[1].drop();
    run(3);
    const again = browser();
    again.send({ type: 'join', code, name: 'B', token });
    expect(again.last('start')).toEqual(before);
    run(0.2);
    expect(again.last('state')!.deer!.places).toHaveLength(4);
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

  it('stops expecting missions from deer who do not come back', () => {
    const { deer, run } = started();
    deer[1].drop();
    run(GRACE - 1);
    expect(deer[0].last('state')!.team.target).toBe(16);
    run(2);
    expect(deer[0].last('state')!.team.target).toBe(8);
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
    type Inside = { round: { game: Game; seats: { actor: Actor; missions: Mission[] }[] } };
    const inside = (room(code) as unknown as Inside).round;
    return { players, run, ...inside };
  };

  it('counts a mission when a player presses use at the right place', () => {
    const { players, run, game, seats } = pair();
    const [{ actor, missions }] = seats;
    const spot = game.forest.spots.find((s) => s.kind === missions[0].kind)!;
    // Only your deer, so nothing nudges it.
    game.actors = [actor];
    Object.assign(actor.mover, { x: spot.x + spot.stand, z: spot.z, speed: 0 });
    players[0].send({ type: 'input', x: 0, z: 0, run: false, use: 'use' });
    run(10, () => players[0].send({ type: 'input', x: 0, z: 0, run: false }));
    expect(players[0].last('state')!.deer!.places[0]).toEqual([game.forest.spots.indexOf(spot)]);
    expect(players[0].last('state')!.team.done).toBe(1);
  });

  it('is won when the team reaches its target', () => {
    const { players, run, seats } = pair();
    const [{ missions }] = seats;
    missions[0].places.push(1, 2, 3);
    missions[1].places.push(0, 0);
    missions[2].places.push(4, 5, 6);
    run(0.1);
    expect(players[0].last('end')).toMatchObject({ reason: 'complete', done: 8, target: 8 });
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
