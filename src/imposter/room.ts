// One imposter room: its players, its lobby and the round being played. No network
// or browser code, so the server uses it for real games and tests drive it directly.
//
// A round: everyone but the imposter sees a secret word. In turn, each player types
// a one-word clue (clues), the group talks (discuss), then votes (vote). If the group
// picks an imposter, that imposter gets one guess at the word (guess). Then reveal.
import {
  MAX_IMPOSTERS,
  type ClientMessage,
  type LobbyPlayer,
  type Outcome,
  type Phase,
  type Result,
  type ServerMessage,
  type Settings,
} from './protocol';
import { CATEGORIES, CATEGORY_NAMES, sameWord } from './words';

export const MAX_PLAYERS = 20;
export const MIN_PLAYERS = 3;
/** Seconds a dropped player keeps their place. */
export const GRACE = 15;
export const CLUE_SECONDS = 25;
export const DISCUSS_SECONDS = 90;
export const VOTE_SECONDS = 30;
export const GUESS_SECONDS = 25;
/** Seconds the results stay up before the room returns to the lobby by itself. */
export const REVEAL_SECONDS = 180;
/** Seconds a dropped player's clue turn waits for them before it is skipped. */
export const TURN_PATIENCE = 5;

export const POINTS = {
  /** A crew member who voted for an imposter. */
  spotted: 2,
  /** Each crew member, when the crew wins. */
  crewWin: 3,
  /** An imposter nobody pinned down. */
  escaped: 5,
  /** An imposter who was caught but guessed the word. */
  guessed: 3,
} as const;

export interface Client {
  send(message: ServerMessage): void;
}

export interface RoomOptions {
  random: () => number;
  /** A hard-to-guess string, used to take a place back after reconnecting. */
  token: () => string;
  /** The host computer's addresses on the local network, for phones to use. */
  addresses?: string[];
}

interface Member {
  id: number;
  token: string;
  name: string;
  client: Client | null;
  /** Seconds since the connection dropped. */
  gone: number;
}

interface Participant {
  id: number;
  name: string;
  imposter: boolean;
}

interface Round {
  phase: Phase;
  /** Seconds left in the phase, or in the current player's turn. */
  left: number;
  category: string;
  word: string;
  people: Participant[];
  order: number[];
  turn: number;
  clues: { id: number; word: string | null }[];
  votes: Map<number, number>;
  accused: number | null;
  guess: string | null;
  result: Result | null;
  /** The whole second last sent, so the countdown reaches players once a second. */
  shown: number;
}

interface Standing {
  points: number;
  last: number | null;
}

/** Imposters for a group this size when the host leaves the number automatic. */
export function imposterCount(setting: number, players: number): number {
  const auto = players >= 10 ? 2 : 1;
  // The crew must always be the clear majority.
  const most = Math.max(1, Math.floor((players - 1) / 2));
  return Math.min(setting || auto, MAX_IMPOSTERS, most);
}

export class Room {
  /** Seconds the room has had nobody connected. */
  idle = 0;
  private readonly members = new Map<number, Member>();
  private nextId = 1;
  private host = 0;
  private round: Round | null = null;
  private settings: Settings = { imposters: 0, category: '' };
  private readonly standings = new Map<string, Standing>();
  /** Times each player has been the imposter, so it goes round fairly. */
  private readonly turns = new Map<string, number>();
  private readonly used = new Set<string>();
  private rounds = 0;

  constructor(
    readonly code: string,
    private readonly options: RoomOptions,
  ) {}

  get playing(): boolean {
    return this.round !== null;
  }

  /** Adds a player, or gives back their place if the token matches. Null if full. */
  join(client: Client, name: string, token?: string): number | null {
    let member = token ? [...this.members.values()].find((m) => m.token === token) : undefined;
    if (member) {
      member.client?.send({ type: 'error', message: 'Opened in another tab.', fatal: true });
    } else {
      if (this.members.size >= MAX_PLAYERS) return null;
      member = { id: this.nextId++, token: this.options.token(), name: this.unique(name), client, gone: 0 };
      if (!this.standings.has(member.name)) this.standings.set(member.name, { points: 0, last: null });
      this.members.set(member.id, member);
    }
    member.client = client;
    member.gone = 0;
    this.idle = 0;
    if (!this.members.has(this.host)) this.host = member.id;

    client.send({ type: 'joined', code: this.code, you: member.id, token: member.token, addresses: this.options.addresses ?? [] });
    this.sendLobby();
    if (this.round) this.sendState(this.round, member);
    return member.id;
  }

  /** The connection dropped. The player may come back. */
  disconnect(id: number, client: Client): void {
    const member = this.members.get(id);
    // An older connection closing must not disturb the one that replaced it.
    if (!member || member.client !== client) return;
    member.client = null;
    this.sendLobby();
  }

  leave(id: number): void {
    if (!this.members.delete(id)) return;
    if (id === this.host) this.passHost();
    this.sendLobby();
    if (this.round) this.sendState(this.round);
  }

  receive(id: number, message: ClientMessage): void {
    const member = this.members.get(id);
    if (!member) return;
    switch (message.type) {
      case 'leave':
        return this.leave(id);
      case 'settings':
      case 'reset-scores':
        if (this.round) return;
        if (id !== this.host) return this.error(member, 'Only the host can change that.');
        if (message.type === 'settings') this.setSettings(message.settings);
        else for (const standing of this.standings.values()) Object.assign(standing, { points: 0, last: null });
        if (message.type === 'reset-scores') this.rounds = 0;
        return this.sendLobby();
      case 'start':
        return this.start(member);
      case 'next':
        if (!this.round) return;
        if (id !== this.host) return this.error(member, 'Only the host can move things on.');
        return this.timeUp(this.round);
      case 'clue':
        return this.clue(member, message.word);
      case 'vote':
        return this.vote(member, message.player);
      case 'guess':
        return this.guess(member, message.word);
    }
  }

  /** Advances the room by `seconds`. */
  tick(seconds: number): void {
    let connected = 0;
    for (const member of [...this.members.values()]) {
      if (member.client) {
        connected++;
        continue;
      }
      const before = member.gone;
      member.gone += seconds;
      if (before < GRACE && member.gone >= GRACE) {
        // In the lobby the place is freed. Mid-round it is kept for their return.
        if (!this.round) this.leave(member.id);
        else if (member.id === this.host) {
          this.passHost();
          this.sendLobby();
        }
      }
    }
    this.idle = connected ? 0 : this.idle + seconds;

    const round = this.round;
    if (!round) return;
    round.left -= seconds;
    if (round.phase !== 'reveal' && round.people.filter((p) => this.here(p.id)).length < MIN_PLAYERS) {
      return this.reveal(round, 'abandoned');
    }
    if (round.left <= 0) return this.timeUp(round);
    // Someone who has gone no longer holds up the vote.
    if (round.phase === 'vote' && round.votes.size > 0 && this.allVoted(round)) return this.count(round);
    // A turn passes if the player whose turn it is has dropped and not come back.
    if (round.phase === 'clues' && this.gone(round.order[round.turn]) >= TURN_PATIENCE) return this.nextTurn(round);
    if (Math.ceil(round.left) !== round.shown) this.sendState(round);
  }

  private setSettings(next: Settings): void {
    const category = CATEGORY_NAMES.includes(next.category) ? next.category : '';
    this.settings = { imposters: next.imposters, category };
  }

  private start(member: Member): void {
    if (this.round) return;
    if (member.id !== this.host) return this.error(member, 'Only the host can start the round.');
    for (const other of [...this.members.values()]) if (!other.client) this.members.delete(other.id);
    const players = [...this.members.values()];
    if (players.length < MIN_PLAYERS) return this.error(member, `A round needs at least ${MIN_PLAYERS} players.`);

    const { random } = this.options;
    // Those who have been the imposter least go first, ties settled at random.
    const queue = players
      .map((p) => ({ p, key: (this.turns.get(p.name) ?? 0) + random() * 0.9 }))
      .sort((a, b) => a.key - b.key)
      .map(({ p }) => p);
    const chosen = new Set(queue.slice(0, imposterCount(this.settings.imposters, players.length)).map((p) => p.id));
    for (const p of players) if (chosen.has(p.id)) this.turns.set(p.name, (this.turns.get(p.name) ?? 0) + 1);

    const { category, word } = this.pickWord();
    const people = players.map((p): Participant => ({ id: p.id, name: p.name, imposter: chosen.has(p.id) }));
    this.round = {
      phase: 'clues',
      left: CLUE_SECONDS,
      category,
      word,
      people,
      order: this.shuffle(people.map((p) => p.id)),
      turn: 0,
      clues: [],
      votes: new Map(),
      accused: null,
      guess: null,
      result: null,
      shown: -1,
    };
    this.sendLobby();
    this.sendState(this.round);
  }

  private pickWord(): { category: string; word: string } {
    const { random } = this.options;
    const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
    const category = this.settings.category || pick(CATEGORY_NAMES);
    let fresh = CATEGORIES[category].filter((w) => !this.used.has(`${category}/${w}`));
    if (fresh.length === 0) {
      for (const w of CATEGORIES[category]) this.used.delete(`${category}/${w}`);
      fresh = CATEGORIES[category];
    }
    const word = pick(fresh);
    this.used.add(`${category}/${word}`);
    return { category, word };
  }

  private shuffle<T>(items: T[]): T[] {
    const list = [...items];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.options.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  private clue(member: Member, text: string): void {
    const round = this.round;
    if (!round || round.phase !== 'clues') return;
    if (round.order[round.turn] !== member.id) return this.error(member, "It's not your turn.");
    if (!text) return this.error(member, 'Type a clue first.');
    if (/\s/.test(text)) return this.error(member, 'One word only.');
    const crew = !round.people.find((p) => p.id === member.id)?.imposter;
    if (crew && sameWord(text, round.word)) return this.error(member, "That's the secret word itself. Give a hint.");
    round.clues.push({ id: member.id, word: text });
    this.nextTurn(round);
  }

  private nextTurn(round: Round): void {
    const gave = round.clues.some((c) => c.id === round.order[round.turn]);
    if (!gave) round.clues.push({ id: round.order[round.turn], word: null });
    round.turn++;
    if (round.turn >= round.order.length) this.enter(round, 'discuss', DISCUSS_SECONDS);
    else {
      round.left = CLUE_SECONDS;
      this.sendState(round);
    }
  }

  private vote(member: Member, player: number): void {
    const round = this.round;
    if (!round || round.phase !== 'vote') return;
    if (!round.people.some((p) => p.id === member.id)) return;
    if (player === member.id || !round.people.some((p) => p.id === player)) return;
    round.votes.set(member.id, player);
    this.sendState(round);
    // Everyone still here has chosen, so there is nothing left to wait for.
    if (this.allVoted(round)) this.count(round);
  }

  private allVoted(round: Round): boolean {
    return round.people.every((p) => !this.here(p.id) || round.votes.has(p.id));
  }

  private guess(member: Member, text: string): void {
    const round = this.round;
    if (!round || round.phase !== 'guess' || round.accused !== member.id) return;
    if (!text) return this.error(member, 'Type your guess first.');
    round.guess = text;
    this.reveal(round, sameWord(text, round.word) ? 'guessed' : 'caught');
  }

  /** A phase has run out of time, or the host moved things on. */
  private timeUp(round: Round): void {
    switch (round.phase) {
      case 'clues':
        return this.nextTurn(round);
      case 'discuss':
        return this.enter(round, 'vote', VOTE_SECONDS);
      case 'vote':
        return this.count(round);
      case 'guess':
        return this.reveal(round, 'caught');
      case 'reveal':
        return this.close();
    }
  }

  private enter(round: Round, phase: Phase, seconds: number): void {
    round.phase = phase;
    round.left = seconds;
    this.sendState(round);
  }

  /** Counts the votes. The most-voted player is accused; a tie accuses nobody. */
  private count(round: Round): void {
    const tally = new Map<number, number>();
    for (const target of round.votes.values()) tally.set(target, (tally.get(target) ?? 0) + 1);
    const top = Math.max(0, ...tally.values());
    const leaders = [...tally].filter(([, n]) => n === top).map(([id]) => id);
    const accused = top > 0 && leaders.length === 1 ? leaders[0] : null;
    round.accused = accused;
    const imposter = round.people.find((p) => p.id === accused)?.imposter;
    if (accused === null) return this.reveal(round, 'escaped');
    if (!imposter) return this.reveal(round, 'framed');
    // The accused imposter still has one chance: name the word.
    this.enter(round, 'guess', GUESS_SECONDS);
  }

  private reveal(round: Round, outcome: Outcome): void {
    const crewWins = outcome === 'caught';
    const impostersWin = outcome === 'guessed' || outcome === 'escaped' || outcome === 'framed';
    const counts = outcome !== 'abandoned';
    const points = round.people.map((p) => {
      let total = 0;
      if (counts && this.here(p.id)) {
        if (p.imposter) {
          if (outcome === 'escaped' || outcome === 'framed') total += POINTS.escaped;
          else if (outcome === 'guessed') total += POINTS.guessed;
        } else {
          const voted = round.votes.get(p.id);
          if (voted !== undefined && round.people.find((q) => q.id === voted)?.imposter) total += POINTS.spotted;
          if (crewWins) total += POINTS.crewWin;
        }
      }
      return { id: p.id, points: total };
    });

    if (counts) {
      this.rounds++;
      for (const standing of this.standings.values()) standing.last = null;
      for (const { id, points: earned } of points) {
        const name = round.people.find((p) => p.id === id)!.name;
        const standing = this.standings.get(name) ?? { points: 0, last: null };
        standing.points += earned;
        standing.last = earned;
        this.standings.set(name, standing);
      }
    }
    round.result = {
      outcome,
      winner: crewWins ? 'crew' : impostersWin ? 'imposters' : null,
      word: round.word,
      imposters: round.people.filter((p) => p.imposter).map((p) => p.id),
      votes: [...round.votes].map(([voter, target]) => ({ voter, target })),
      guess: round.guess,
      points,
    };
    this.enter(round, 'reveal', REVEAL_SECONDS);
    this.sendLobby();
  }

  /** The results are done with; everyone goes back to the lobby. */
  private close(): void {
    this.round = null;
    // Free the places of anyone who did not come back during the round.
    for (const member of [...this.members.values()]) {
      if (!member.client && member.gone >= GRACE) this.members.delete(member.id);
    }
    if (!this.members.has(this.host)) this.passHost();
    this.sendLobby();
  }

  /** Seconds this player has been disconnected, or 0 if they are connected. */
  private gone(id: number): number {
    const member = this.members.get(id);
    return !member ? Infinity : member.client ? 0 : member.gone;
  }

  /** Whether this player is still taking part, allowing for a short dropout. */
  private here(id: number): boolean {
    const member = this.members.get(id);
    return member !== undefined && (member.client !== null || member.gone < GRACE);
  }

  private sendState(round: Round, only?: Member): void {
    round.shown = Math.ceil(round.left);
    const revealed = round.phase === 'reveal';
    for (const member of only ? [only] : this.members.values()) {
      if (!member.client) continue;
      const me = round.people.find((p) => p.id === member.id);
      const role = me ? (me.imposter ? 'imposter' : 'crew') : 'watching';
      member.client.send({
        type: 'state',
        phase: round.phase,
        left: Math.max(0, round.shown),
        category: round.category,
        // Onlookers never see the word until the results.
        word: role === 'crew' || revealed ? round.word : null,
        role,
        partners: me?.imposter ? round.people.filter((p) => p.imposter && p.id !== me.id).map((p) => p.id) : [],
        players: round.people.map((p) => ({ id: p.id, name: p.name, here: this.here(p.id) })),
        turn: round.phase === 'clues' ? (round.order[round.turn] ?? null) : null,
        clues: round.clues,
        voted: [...round.votes.keys()],
        myVote: round.votes.get(member.id) ?? null,
        accused: round.accused,
        result: round.result,
      });
    }
  }

  private sendLobby(): void {
    const players: LobbyPlayer[] = [...this.members.values()].map((m) => ({
      id: m.id,
      name: m.name,
      connected: m.client !== null,
      ...(this.standings.get(m.name) ?? { points: 0, last: null }),
    }));
    this.broadcast({
      type: 'lobby',
      players,
      host: this.host,
      playing: this.round !== null,
      settings: this.settings,
      categories: CATEGORY_NAMES,
      rounds: this.rounds,
      minPlayers: MIN_PLAYERS,
    });
  }

  private passHost(): void {
    const next = [...this.members.values()].find((m) => m.client);
    if (next) this.host = next.id;
  }

  private broadcast(message: ServerMessage): void {
    for (const member of this.members.values()) member.client?.send(message);
  }

  private error(member: Member, message: string): void {
    member.client?.send({ type: 'error', message, fatal: false });
  }

  private unique(name: string): string {
    const taken = new Set([...this.members.values()].map((m) => m.name));
    let candidate = name;
    for (let n = 2; taken.has(candidate); n++) candidate = `${name} ${n}`;
    return candidate;
  }
}
