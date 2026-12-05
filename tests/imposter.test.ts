import { describe, expect, it } from 'vitest';
import { Hub } from '../src/imposter/hub';
import { parseClientMessage, type ServerMessage } from '../src/imposter/protocol';
import {
  CLUE_SECONDS,
  DISCUSS_SECONDS,
  GRACE,
  imposterCount,
  POINTS,
  REVEAL_SECONDS,
  Room,
  TURN_PATIENCE,
  VOTE_SECONDS,
} from '../src/imposter/room';
import { CATEGORIES, sameWord } from '../src/imposter/words';

type State = Extract<ServerMessage, { type: 'state' }>;
type Lobby = Extract<ServerMessage, { type: 'lobby' }>;

function seeded(seed = 7) {
  let x = seed;
  return () => {
    x = (x * 1664525 + 1013904223) % 4294967296;
    return x / 4294967296;
  };
}

function table(count: number, seed = 7) {
  let n = 0;
  const room = new Room('ABCD', { random: seeded(seed), token: () => `token${n++}` });
  const people = Array.from({ length: count }, (_, i) => {
    const inbox: ServerMessage[] = [];
    const client = { send: (m: ServerMessage) => inbox.push(m) };
    const id = room.join(client, `P${i}`)!;
    return {
      id,
      client,
      inbox,
      get state() {
        return inbox.findLast((m): m is State => m.type === 'state');
      },
      get lobby() {
        return inbox.findLast((m): m is Lobby => m.type === 'lobby')!;
      },
      get errors() {
        return inbox.filter((m) => m.type === 'error');
      },
    };
  });
  return { room, people, host: people[0] };
}

type Table = ReturnType<typeof table>;
type Person = Table['people'][number];

/** Plays the clue phase: whoever's turn it is gives a clue. */
function giveClues(t: Table) {
  for (let i = 0; i < t.people.length; i++) {
    const turn = t.host.state!.turn;
    const who = t.people.find((p) => p.id === turn)!;
    t.room.receive(who.id, { type: 'clue', word: `hint${i}` });
  }
}

function toVote(t: Table) {
  giveClues(t);
  t.room.receive(t.host.id, { type: 'next' });
  expect(t.host.state!.phase).toBe('vote');
}

const imposterOf = (t: Table): Person => t.people.find((p) => p.state!.role === 'imposter')!;
const crewOf = (t: Table): Person[] => t.people.filter((p) => p.state!.role === 'crew');

/** Everyone votes for `target`, except the target, who votes for someone else. */
function everyoneVotes(t: Table, target: Person) {
  for (const p of t.people) {
    const choice = p === target ? t.people.find((q) => q !== target)! : target;
    t.room.receive(p.id, { type: 'vote', player: choice.id });
  }
}

describe('starting', () => {
  it('needs three players and the host', () => {
    const t = table(2);
    t.room.receive(t.host.id, { type: 'start' });
    expect(t.room.playing).toBe(false);
    expect(t.host.errors.at(-1)).toMatchObject({ message: expect.stringContaining('at least 3') });

    const three = table(3);
    three.room.receive(three.people[1].id, { type: 'start' });
    expect(three.room.playing).toBe(false);
    three.room.receive(three.host.id, { type: 'start' });
    expect(three.room.playing).toBe(true);
  });

  it('chooses the imposter count from the group size', () => {
    expect(imposterCount(0, 3)).toBe(1);
    expect(imposterCount(0, 9)).toBe(1);
    expect(imposterCount(0, 10)).toBe(2);
    expect(imposterCount(3, 4)).toBe(1);
    expect(imposterCount(3, 8)).toBe(3);
    expect(imposterCount(1, 15)).toBe(1);
  });

  it('only lets the host change settings, and ignores unknown categories', () => {
    const t = table(4);
    t.room.receive(t.people[1].id, { type: 'settings', settings: { imposters: 2, category: 'Animals' } });
    expect(t.host.lobby.settings).toEqual({ imposters: 0, category: '' });
    t.room.receive(t.host.id, { type: 'settings', settings: { imposters: 2, category: 'Animals' } });
    expect(t.host.lobby.settings).toEqual({ imposters: 2, category: 'Animals' });
    t.room.receive(t.host.id, { type: 'settings', settings: { imposters: 2, category: 'Nonsense' } });
    expect(t.host.lobby.settings.category).toBe('');
  });
});

describe('inviting others', () => {
  it('tells players the host computer’s network addresses', () => {
    const addresses = ['http://192.168.0.5:4000'];
    const room = new Room('ABCD', { random: seeded(), token: () => 't', addresses });
    const inbox: ServerMessage[] = [];
    room.join({ send: (m) => inbox.push(m) }, 'Host');
    expect(inbox.find((m) => m.type === 'joined')).toMatchObject({ addresses });
  });

  it('sends an empty list when there is no network', () => {
    const t = table(1);
    expect(t.host.inbox.find((m) => m.type === 'joined')).toMatchObject({ addresses: [] });
  });
});

describe('secrets', () => {
  it('tells the crew the word and the imposter only the category', () => {
    const t = table(6);
    t.room.receive(t.host.id, { type: 'settings', settings: { imposters: 0, category: 'Animals' } });
    t.room.receive(t.host.id, { type: 'start' });
    const imposters = t.people.filter((p) => p.state!.role === 'imposter');
    expect(imposters).toHaveLength(1);
    for (const p of t.people) {
      expect(p.state!.category).toBe('Animals');
      if (p.state!.role === 'imposter') expect(p.state!.word).toBeNull();
      else expect(CATEGORIES.Animals).toContain(p.state!.word);
      // Nothing sent to anyone says who the imposter is before the results.
      expect(p.state!.result).toBeNull();
      const states = p.inbox.filter((m) => m.type === 'state');
      expect(JSON.stringify(states)).not.toContain('"imposters"');
    }
  });

  it('keeps the word from late joiners until the results', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    const inbox: ServerMessage[] = [];
    t.room.join({ send: (m) => inbox.push(m) }, 'Late');
    const state = inbox.findLast((m): m is State => m.type === 'state')!;
    expect(state.role).toBe('watching');
    expect(state.word).toBeNull();
  });

  it('tells two imposters about each other', () => {
    const t = table(5);
    t.room.receive(t.host.id, { type: 'settings', settings: { imposters: 2, category: '' } });
    t.room.receive(t.host.id, { type: 'start' });
    const [a, b] = t.people.filter((p) => p.state!.role === 'imposter');
    expect(a.state!.partners).toEqual([b.id]);
    expect(b.state!.partners).toEqual([a.id]);
    expect(crewOf(t)[0].state!.partners).toEqual([]);
  });

  it('gives each player a turn as the imposter before anyone gets a second', () => {
    const t = table(4);
    const seen = new Set<number>();
    for (let round = 0; round < 4; round++) {
      t.room.receive(t.host.id, { type: 'start' });
      seen.add(imposterOf(t).id);
      t.room.tick(1000); // lets every phase run out
      for (let i = 0; i < 10 && t.room.playing; i++) t.room.tick(1000);
    }
    expect(seen.size).toBe(4);
  });
});

describe('clues', () => {
  it('goes round in order and accepts one word from the right player', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    const first = t.people.find((p) => p.id === t.host.state!.turn)!;
    const other = t.people.find((p) => p !== first)!;

    t.room.receive(other.id, { type: 'clue', word: 'early' });
    expect(other.errors.at(-1)).toMatchObject({ message: "It's not your turn." });
    t.room.receive(first.id, { type: 'clue', word: 'two words' });
    expect(first.errors.at(-1)).toMatchObject({ message: 'One word only.' });

    t.room.receive(first.id, { type: 'clue', word: 'fine' });
    expect(t.host.state!.clues).toEqual([{ id: first.id, word: 'fine' }]);
    expect(t.host.state!.turn).not.toBe(first.id);
  });

  it('stops the crew from giving the secret word away, but not the imposter', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    const word = crewOf(t)[0].state!.word!;
    for (let i = 0; i < 4; i++) {
      const turn = t.people.find((p) => p.id === t.host.state!.turn)!;
      t.room.receive(turn.id, { type: 'clue', word: word.replace(/\s/g, '').toUpperCase() });
      if (turn.state!.role === 'crew' && !/\s/.test(word)) {
        expect(turn.errors.at(-1)).toMatchObject({ message: expect.stringContaining('secret word') });
        t.room.receive(turn.id, { type: 'clue', word: 'hint' });
      }
    }
    expect(['discuss', 'clues']).toContain(t.host.state!.phase);
  });

  it('skips a player who runs out of time, then moves on to discussion', () => {
    const t = table(3);
    t.room.receive(t.host.id, { type: 'start' });
    for (let i = 0; i < 3; i++) t.room.tick(CLUE_SECONDS + 1);
    expect(t.host.state!.phase).toBe('discuss');
    expect(t.host.state!.clues.map((c) => c.word)).toEqual([null, null, null]);
    t.room.tick(DISCUSS_SECONDS + 1);
    expect(t.host.state!.phase).toBe('vote');
  });

  it('skips a player who dropped, after a few seconds', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    const first = t.people.find((p) => p.id === t.host.state!.turn)!;
    t.room.disconnect(first.id, first.client);
    t.room.tick(TURN_PATIENCE - 1);
    expect(t.host.state!.clues).toEqual([]);
    t.room.tick(1.25);
    expect(t.host.state!.clues[0]).toEqual({ id: first.id, word: null });
  });
});

describe('voting and results', () => {
  it('gives a caught imposter one guess, and a wrong one lets the crew win', () => {
    const t = table(5);
    t.room.receive(t.host.id, { type: 'start' });
    toVote(t);
    const imposter = imposterOf(t);
    everyoneVotes(t, imposter);
    expect(t.host.state!.phase).toBe('guess');
    expect(t.host.state!.accused).toBe(imposter.id);

    // Only the accused may guess.
    const crew = crewOf(t)[0];
    t.room.receive(crew.id, { type: 'guess', word: crew.state!.word! });
    expect(t.host.state!.phase).toBe('guess');

    t.room.receive(imposter.id, { type: 'guess', word: 'definitely wrong' });
    const { result } = t.host.state!;
    expect(result).toMatchObject({ outcome: 'caught', winner: 'crew', imposters: [imposter.id] });
    const points = new Map(result!.points.map((p) => [p.id, p.points]));
    expect(points.get(imposter.id)).toBe(0);
    // Four crew: all but one voted for the imposter, and all share the win.
    for (const p of crewOf(t)) {
      expect(points.get(p.id)).toBe(POINTS.crewWin + POINTS.spotted);
    }
  });

  it('lets a caught imposter win by naming the word', () => {
    const t = table(5);
    t.room.receive(t.host.id, { type: 'start' });
    toVote(t);
    const imposter = imposterOf(t);
    everyoneVotes(t, imposter);
    t.room.receive(imposter.id, { type: 'guess', word: crewOf(t)[0].state!.word!.toUpperCase() });
    expect(t.host.state!.result).toMatchObject({ outcome: 'guessed', winner: 'imposters' });
    const mine = t.host.state!.result!.points.find((p) => p.id === imposter.id)!;
    expect(mine.points).toBe(POINTS.guessed);
  });

  it('lets the crew win if the accused imposter runs out of time to guess', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    toVote(t);
    everyoneVotes(t, imposterOf(t));
    t.room.tick(60);
    expect(t.host.state!.result?.outcome).toBe('caught');
  });

  it('lets the imposter escape when the votes are tied', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    toVote(t);
    const [a, b, c, d] = t.people;
    t.room.receive(a.id, { type: 'vote', player: b.id });
    t.room.receive(b.id, { type: 'vote', player: a.id });
    t.room.receive(c.id, { type: 'vote', player: a.id });
    t.room.receive(d.id, { type: 'vote', player: b.id });
    expect(t.host.state!.result).toMatchObject({ outcome: 'escaped', winner: 'imposters' });
    const mine = t.host.state!.result!.points.find((p) => p.id === imposterOf(t).id)!;
    expect(mine.points).toBe(POINTS.escaped);
  });

  it('lets the imposter win when the group accuses a crew member', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    toVote(t);
    const victim = crewOf(t)[0];
    everyoneVotes(t, victim);
    expect(t.host.state!.result).toMatchObject({ outcome: 'framed', winner: 'imposters' });
  });

  it('cannot vote for yourself or a stranger, and counts when time is up', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    toVote(t);
    t.room.receive(t.host.id, { type: 'vote', player: t.host.id });
    t.room.receive(t.host.id, { type: 'vote', player: 999 });
    expect(t.host.state!.voted).toEqual([]);
    t.room.tick(VOTE_SECONDS + 1);
    // Nobody voted, so nobody is accused.
    expect(t.host.state!.result?.outcome).toBe('escaped');
  });

  it('reveals the imposter only in the results, and adds points to the lobby', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    toVote(t);
    const imposter = imposterOf(t);
    everyoneVotes(t, imposter);
    t.room.receive(imposter.id, { type: 'guess', word: 'nope' });
    expect(t.host.lobby.rounds).toBe(1);
    const total = t.host.lobby.players.reduce((sum, p) => sum + p.points, 0);
    expect(total).toBeGreaterThan(0);

    // The host closes the results and the room is a lobby again.
    t.room.receive(t.people[1].id, { type: 'next' });
    expect(t.room.playing).toBe(true);
    t.room.receive(t.host.id, { type: 'next' });
    expect(t.room.playing).toBe(false);
    expect(t.host.lobby.playing).toBe(false);
  });

  it('returns to the lobby by itself after the results have been up a while', () => {
    const t = table(3);
    t.room.receive(t.host.id, { type: 'start' });
    t.room.tick(10000);
    for (let i = 0; i < 6 && t.room.playing; i++) t.room.tick(REVEAL_SECONDS + 1);
    expect(t.room.playing).toBe(false);
  });
});

describe('players leaving', () => {
  it('cancels the round, with no points, if too few players remain', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    t.room.leave(t.people[3].id);
    t.room.leave(t.people[2].id);
    t.room.tick(0.25);
    expect(t.host.state!.result).toMatchObject({ outcome: 'abandoned', winner: null });
    expect(t.host.lobby.rounds).toBe(0);
  });

  it('stops waiting for a voter who has been gone too long', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    toVote(t);
    const dropped = t.people[3];
    t.room.disconnect(dropped.id, dropped.client);
    const [a, b, c] = t.people;
    t.room.receive(a.id, { type: 'vote', player: b.id });
    t.room.receive(b.id, { type: 'vote', player: c.id });
    t.room.receive(c.id, { type: 'vote', player: a.id });
    // Their place is held at first, so the vote waits.
    expect(t.host.state!.phase).toBe('vote');
    t.room.tick(GRACE + 1);
    expect(t.host.state!.phase).toBe('reveal');
  });

  it('puts a returning player back where they were, by token', () => {
    const t = table(4);
    t.room.receive(t.host.id, { type: 'start' });
    const away = t.people[2];
    t.room.disconnect(away.id, away.client);
    const inbox: ServerMessage[] = [];
    const id = t.room.join({ send: (m) => inbox.push(m) }, 'Whoever', 'token2');
    expect(id).toBe(away.id);
    const state = inbox.findLast((m): m is State => m.type === 'state')!;
    expect(state.role).toBe(away.state!.role);
    expect(state.word).toBe(away.state!.word);
  });
});

describe('words and messages', () => {
  it('has enough words in every category, with no repeats', () => {
    for (const [name, words] of Object.entries(CATEGORIES)) {
      expect(words.length, name).toBeGreaterThanOrEqual(15);
      expect(new Set(words.map((w) => w.toLowerCase())).size, name).toBe(words.length);
    }
  });

  it('accepts guesses that differ in case, spacing and a plural', () => {
    expect(sameWord('nasi  LEMAK', 'Nasi lemak')).toBe(true);
    expect(sameWord('elephants', 'Elephant')).toBe(true);
    expect(sameWord('tiger', 'Elephant')).toBe(false);
    expect(sameWord('', 'Elephant')).toBe(false);
  });

  it('rejects malformed messages from browsers', () => {
    expect(parseClientMessage(null)).toBeNull();
    expect(parseClientMessage({ type: 'nope' })).toBeNull();
    expect(parseClientMessage({ type: 'clue', word: 5 })).toBeNull();
    expect(parseClientMessage({ type: 'vote', player: 'x' })).toBeNull();
    expect(parseClientMessage({ type: 'settings', settings: { imposters: 9, category: '' } })).toBeNull();
    expect(parseClientMessage({ type: 'clue', word: '  hi\u0000 there  ' })).toEqual({ type: 'clue', word: 'hi there' });
    expect(parseClientMessage({ type: 'clue', word: 'x'.repeat(100) })).toMatchObject({ word: 'x'.repeat(24) });
  });
});

describe('the hub', () => {
  function connect(hub: Hub) {
    const inbox: ServerMessage[] = [];
    const connection = hub.connect({ send: (m) => inbox.push(m) });
    return { inbox, connection };
  }
  const hub = () => new Hub({ random: seeded(3), token: () => 'tok', password: 'AFIQ' });

  it('opens rooms only for the host code', () => {
    const h = hub();
    const a = connect(h);
    a.connection.message({ type: 'create', name: 'A', password: 'nope' });
    expect(a.inbox.at(-1)).toMatchObject({ type: 'error', fatal: true });
    expect(h.rooms.size).toBe(0);

    const b = connect(h);
    b.connection.message({ type: 'join', name: 'B', code: 'afiq' });
    expect(b.inbox.at(-1)).toEqual({ type: 'unlocked' });
    b.connection.message({ type: 'create', name: 'B', password: 'AFIQ' });
    expect(h.rooms.size).toBe(1);
    expect(b.inbox.some((m) => m.type === 'joined')).toBe(true);
  });

  it('lets others join by code and rejects a wrong one', () => {
    const h = hub();
    const host = connect(h);
    host.connection.message({ type: 'create', name: 'A', password: 'AFIQ' });
    const code = [...h.rooms.keys()][0];

    const guest = connect(h);
    guest.connection.message({ type: 'join', name: 'G', code });
    expect(guest.inbox.some((m) => m.type === 'joined')).toBe(true);

    const lost = connect(h);
    lost.connection.message({ type: 'join', name: 'L', code: 'ZZZZ' });
    expect(lost.inbox.at(-1)).toMatchObject({ type: 'error', message: 'No room has that code.' });
  });

  it('removes a room nobody has been in for a while', () => {
    const h = hub();
    const host = connect(h);
    host.connection.message({ type: 'create', name: 'A', password: 'AFIQ' });
    host.connection.closed();
    h.tick(30);
    expect(h.rooms.size).toBe(1);
    h.tick(40);
    expect(h.rooms.size).toBe(0);
  });
});
