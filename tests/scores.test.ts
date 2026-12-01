// Points and turns, alone and through a room over several rounds.
import { describe, expect, it } from 'vitest';
import { randomFrom } from '../src/forest/layout';
import type { ClientMessage, ServerMessage } from '../src/net/protocol';
import { GRACE, Room, type RoomOptions } from '../src/net/room';
import { autoHunters, hunterCount, POINTS, roundPoints, Scoreboard, winnerOf, type Performance } from '../src/net/scores';

const deer = (extra: Partial<Performance> = {}): Performance => ({
  role: 'deer', missions: 0, out: false, catches: 0, knockdowns: 0, present: true, ...extra,
});
const hunter = (extra: Partial<Performance> = {}): Performance => deer({ role: 'hunter', ...extra });

describe('points', () => {
  it('reward a deer for missions, escaping, knockdowns and winning', () => {
    expect(roundPoints(deer({ missions: 6, knockdowns: 1 }), 'deer')).toBe(
      6 * POINTS.mission + POINTS.knockdown + POINTS.escape + POINTS.win,
    );
    expect(roundPoints(deer({ missions: 4, out: true }), 'hunter')).toBe(4);
  });

  it('reward a hunter for catches, staying up and winning', () => {
    expect(roundPoints(hunter({ catches: 3 }), 'hunter')).toBe(3 * POINTS.catch + POINTS.standing + POINTS.win);
    expect(roundPoints(hunter({ catches: 1, out: true }), 'deer')).toBe(POINTS.catch);
  });

  it('give someone who left only what they did', () => {
    expect(roundPoints(deer({ missions: 3, present: false }), 'deer')).toBe(3);
    expect(roundPoints(hunter({ catches: 2, present: false }), 'hunter')).toBe(2 * POINTS.catch);
  });

  it('know which side won', () => {
    for (const reason of ['complete', 'hunted-down', 'hunters-left'] as const) expect(winnerOf(reason)).toBe('deer');
    for (const reason of ['caught', 'survived', 'time'] as const) expect(winnerOf(reason)).toBe('hunter');
    expect(winnerOf('abandoned')).toBeNull();
  });
});

describe('number of hunters', () => {
  it('suits the size of the group', () => {
    expect([2, 5, 6, 10, 11, 15, 20].map(autoHunters)).toEqual([1, 1, 2, 2, 3, 3, 3]);
    expect(hunterCount(0, 15)).toBe(3);
  });

  it('can be set, but always leaves a deer', () => {
    expect(hunterCount(1, 15)).toBe(1);
    expect(hunterCount(3, 3)).toBe(2);
    expect(hunterCount(0, 1)).toBe(0);
  });
});

describe('taking turns', () => {
  const group = (size: number) => {
    const random = randomFrom(5);
    return Array.from({ length: size }, (_, i) => ({ name: `P${i}`, tiebreak: random() }));
  };
  const play = (board: Scoreboard, players: { name: string; tiebreak: number }[], hunters: number) => {
    const chosen = board.pickHunters(players, hunters);
    board.record(players.map((p) => ({ name: p.name, role: chosen.has(p.name) ? 'hunter' : 'deer', points: 1 })));
    return chosen;
  };

  it('gives all 15 players one turn in 5 rounds', () => {
    const board = new Scoreboard();
    const players = group(15);
    for (const p of players) board.add(p.name, []);
    const hunted = Array.from({ length: 5 }, () => [...play(board, players, 3)]).flat();
    expect(new Set(hunted).size).toBe(15);
    expect(players.every((p) => board.standing(p.name).hunted === 1)).toBe(true);
  });

  it('never lets anyone get two turns ahead', () => {
    const board = new Scoreboard();
    const players = group(14);
    for (const p of players) board.add(p.name, []);
    for (let round = 0; round < 20; round++) {
      play(board, players, 3);
      const turns = players.map((p) => board.standing(p.name).hunted);
      expect(Math.max(...turns) - Math.min(...turns)).toBeLessThanOrEqual(1);
    }
  });

  it('does not let a late joiner jump the queue again and again', () => {
    const board = new Scoreboard();
    const players = group(6);
    for (const p of players) board.add(p.name, []);
    for (let round = 0; round < 9; round++) play(board, players, 2);
    const late = { name: 'Late', tiebreak: 0 };
    board.add(late.name, players.map((p) => p.name));
    const everyone = [...players, late];
    let turns = 0;
    for (let round = 0; round < 7; round++) turns += Number(play(board, everyone, 2).has('Late'));
    expect(turns).toBeLessThanOrEqual(3);
    expect(turns).toBeGreaterThanOrEqual(1);
  });
});

describe('scores in a room', () => {
  function lobby(size: number, options: Partial<RoomOptions> = {}) {
    let tokens = 0;
    const room = new Room('SCORE', { random: randomFrom(9), token: () => `t${++tokens}`, rotate: true, ...options });
    const join = (name: string) => {
      const inbox: ServerMessage[] = [];
      const client = { send: (m: ServerMessage) => inbox.push(JSON.parse(JSON.stringify(m)) as ServerMessage) };
      const id = room.join(client, name)!;
      const last = <T extends ServerMessage['type']>(type: T) =>
        inbox.findLast((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
      return { id, client, inbox, last, send: (m: ClientMessage) => room.receive(id, m) };
    };
    const players = Array.from({ length: size }, (_, i) => join(`P${i}`));
    const board = () => players[0].last('lobby')!;
    const hunters = () => board().players.filter((p) => p.role === 'hunter').map((p) => p.name);
    /** Starts a round and lets the clock run out. */
    const playOut = () => {
      players[0].send({ type: 'start' });
      (room as unknown as { round: { left: number } }).round.left = 0.01;
      for (let i = 0; i < 3; i++) room.tick();
    };
    return { room, players, join, board, hunters, playOut };
  }

  it('shows who will hunt, and then picks exactly them', () => {
    const { players, hunters } = lobby(8);
    const shown = hunters();
    expect(shown).toHaveLength(2);
    players[0].send({ type: 'start' });
    const hunting = players.filter((p) => p.last('start')!.role === 'hunter').map((p) => `P${p.id - 1}`);
    expect(hunting).toEqual(shown);
  });

  it('keeps a running total and moves the hunter role on', () => {
    const { players, board, hunters, playOut } = lobby(4);
    const seen = new Set<string>();
    for (let round = 0; round < 4; round++) {
      seen.add(hunters()[0]);
      playOut();
    }
    expect(seen.size).toBe(4);
    expect(board().rounds).toBe(4);
    // Time ran out each round: a hunter scored winning and standing, a deer escaping.
    const hunting = POINTS.win + POINTS.standing;
    expect(board().players.map((p) => p.points)).toEqual(Array(4).fill(hunting + 3 * POINTS.escape));
    expect(players[0].last('end')!.results.map((r) => r.points).sort((a, b) => a - b)).toEqual([
      POINTS.escape, POINTS.escape, POINTS.escape, hunting,
    ]);
  });

  it('scores nothing for a round every deer abandoned', () => {
    const { players, room } = lobby(3);
    players[0].send({ type: 'start' });
    for (const p of players) if (p.last('start')!.role === 'deer') p.send({ type: 'leave' });
    room.tick();
    const left = players.find((p) => p.last('start')!.role === 'hunter')!;
    expect(left.last('end')!.reason).toBe('abandoned');
    expect(left.last('lobby')!.rounds).toBe(0);
    expect(left.last('lobby')!.players[0]).toMatchObject({ points: 0, hunted: 0 });
  });

  it('gives back a score to someone who returns with the same name', () => {
    const { players, room, join, board, playOut } = lobby(3);
    playOut();
    const before = board().players.find((p) => p.name === 'P2')!.points;
    room.disconnect(players[2].id, players[2].client);
    for (let i = 0; i < (GRACE + 1) * 60; i++) room.tick();
    expect(board().players).toHaveLength(2);
    expect(board().away).toMatchObject([{ name: 'P2', points: before }]);
    join('P2');
    expect(board().away).toEqual([]);
    expect(board().players.find((p) => p.name === 'P2')!.points).toBe(before);
  });

  it('lets only the host change settings or erase scores', () => {
    const { players, board, hunters, playOut } = lobby(8);
    players[1].send({ type: 'settings', rotate: false, hunters: 1 });
    players[1].send({ type: 'reset-scores' });
    expect(board().rotate).toBe(true);
    expect(players[1].last('error')!.message).toMatch(/host/);

    players[0].send({ type: 'settings', rotate: true, hunters: 3 });
    expect(hunters()).toHaveLength(3);
    playOut();
    players[0].send({ type: 'reset-scores' });
    expect(board().rounds).toBe(0);
    expect(board().players.every((p) => p.points === 0 && p.hunted === 0)).toBe(true);
  });

  it('lets players choose roles only when turns are off', () => {
    const { players, board } = lobby(3);
    const deerPlayer = players.find((p) => board().players.find((i) => i.id === p.id)!.role === 'deer')!;
    deerPlayer.send({ type: 'role', role: 'hunter' });
    expect(deerPlayer.last('error')!.message).toMatch(/turns/);
    players[0].send({ type: 'settings', rotate: false, hunters: 0 });
    deerPlayer.send({ type: 'role', role: 'hunter' });
    expect(board().players.find((i) => i.id === deerPlayer.id)!.role).toBe('hunter');
  });

  it('needs two players to take turns', () => {
    const { players } = lobby(1);
    players[0].send({ type: 'start' });
    expect(players[0].last('start')).toBeUndefined();
    expect(players[0].last('error')!.message).toMatch(/2 players/);
  });
});
