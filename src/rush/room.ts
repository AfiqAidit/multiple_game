// One rush room: its players, two teams and the match being played. No network or
// browser code, so the server uses it for real games and tests drive it directly.
//
// A match is a few rounds. Each round is a short mini-game that every player plays
// at once on their own phone (`intro`, `play`, `score`). A team's round score is the
// average of its players, and the totals decide the winner (`final`).
//
// The host is a screen: the laptop on the TV, which also shows the live scores.
import { GAMES, GAME_IDS, SPECIAL_ID, type GameId } from './games';
import { shuffled } from './games/types';
import {
  parseSettings,
  type ClientMessage,
  type Final,
  type Kind,
  type Phase,
  type RoundResult,
  type RushPlayer,
  type ServerMessage,
  type Settings,
} from './protocol';
import { CHOICES, isChoice } from './pets';
import { deal, leaders, points, smaller, teamScore, type Team } from './teams';

export const MAX_PLAYERS = 24;
export const MAX_SCREENS = 3;
export const MIN_PLAYERS = 2;
/** Seconds a dropped player keeps their place. */
export const GRACE = 15;
export const INTRO_SECONDS = 6;
export const SCORE_SECONDS = 7;
/** Seconds after the clock runs out for phones to send their results. */
export const SUBMIT_GRACE = 2;
/** Seconds a test round's results stay up, so there is time to read them. */
export const TEST_SCORE_SECONDS = 120;
/** Seconds the final results stay up before the room returns to the lobby. */
export const FINAL_SECONDS = 300;
/** Players shown as most valuable at the end. */
const MVPS = 3;
/** The longest the live bars are held back between updates. */
const LIVE_EVERY = 0.5;
/** Seconds between one player's cheers. */
export const CHEER_EVERY = 0.35;

export interface Client {
  send(message: ServerMessage): void;
}

export interface RoomOptions {
  random: () => number;
  /** A hard-to-guess string, used to take a place back after reconnecting. */
  token: () => string;
  /** This computer's addresses on the local network, for phones to use. */
  addresses?: string[];
}

interface Member {
  id: number;
  token: string;
  name: string;
  kind: Kind;
  team: Team;
  client: Client | null;
  /** Seconds since the connection dropped. */
  gone: number;
  /** Chose to leave during a match: the place is kept only until it ends. */
  left: boolean;
  pet: number;
  /** Seconds before this player may cheer again. */
  quiet: number;
}

interface Match {
  phase: Exclude<Phase, 'lobby'>;
  /** Seconds left in the phase. In `play` this includes the time to send results. */
  left: number;
  /** Normal rounds begun so far, which the players see as "Round 3 of 6". The special round is not counted. */
  round: number;
  /** Normal rounds in the match. */
  rounds: number;
  /** Every round begun so far, the special one too. */
  at: number;
  /** The rounds in order, with the special round among them when it is on. */
  order: GameId[];
  /** One game the host is trying out. */
  test: boolean;
  game: GameId;
  seed: number;
  puzzle: unknown;
  /** Who is playing this round. */
  people: Set<number>;
  /** Each player's score so far, as the phone reports it. */
  live: Map<number, number>;
  /** Each player's checked score, once they have sent their result. */
  raw: Map<number, number>;
  /** Points added up over the rounds, for each player and each team. */
  totals: Map<number, number>;
  /** How many teams this match has. */
  teams: number;
  teamTotals: number[];
  teamLast: (number | null)[];
  result: RoundResult | null;
  final: Final | null;
  /** The whole second last sent, so the countdown reaches everyone once a second. */
  shown: number;
  sinceSent: number;
  dirty: boolean;
}

/**
 * The games for a match, drawn from `pool`. None repeats while there are enough to
 * go round, and the ones left out of the last match are sure to be in this one.
 */
export function lineup(rounds: number, random: () => number, last: GameId[] = [], pool: GameId[] = GAME_IDS): GameId[] {
  const unplayed = shuffled(pool.filter((id) => !last.includes(id)), random);
  const played = shuffled(pool.filter((id) => last.includes(id)), random);
  // Chosen with the left-out ones first, then mixed so they do not always open.
  const order = shuffled([...unplayed, ...played].slice(0, Math.min(rounds, pool.length)), random);
  while (order.length < rounds) {
    const batch = shuffled(pool, random);
    // Never the same game twice in a row, unless it is the only one.
    if (batch.length > 1 && batch[0] === order[order.length - 1]) batch.push(batch.shift()!);
    order.push(...batch);
  }
  return order.slice(0, rounds);
}

/**
 * Where the special round goes among the `rounds` normal ones, counting from 0: in
 * the last third of the match, which has one more round than that.
 */
export function specialSlot(rounds: number, random: () => number): number {
  const first = Math.floor((2 * (rounds + 1)) / 3);
  return first + Math.floor(random() * (rounds + 1 - first));
}

/** The normal rounds with the special round put into the last third. */
export function withSpecial(order: GameId[], random: () => number): GameId[] {
  const list = [...order];
  list.splice(specialSlot(order.length, random), 0, SPECIAL_ID);
  return list;
}

export class Room {
  /** Seconds the room has had nobody connected. */
  idle = 0;
  private readonly members = new Map<number, Member>();
  private nextId = 1;
  private host = 0;
  private match: Match | null = null;
  private settings: Settings = { rounds: 6, games: [...GAME_IDS], teams: 2, surprise: true };
  /** The games played in the latest match, so the next one can differ. */
  private recent: GameId[] = [];

  constructor(
    readonly code: string,
    private readonly options: RoomOptions,
  ) {}

  get playing(): boolean {
    return this.match !== null;
  }

  /** Adds a member, or gives back their place if the token matches. Null if full. */
  join(client: Client, name: string, token?: string, kind: string = 'player'): number | null {
    let member = token ? [...this.members.values()].find((m) => m.token === token) : undefined;
    if (member) {
      member.client?.send({ type: 'error', message: 'Opened in another tab.', fatal: true });
      member.left = false;
    } else {
      const screen = kind === 'screen';
      const count = [...this.members.values()].filter((m) => (m.kind === 'screen') === screen).length;
      if (count >= (screen ? MAX_SCREENS : MAX_PLAYERS)) return null;
      member = {
        id: this.nextId++,
        token: this.options.token(),
        name: screen ? 'Screen' : this.unique(name),
        kind: screen ? 'screen' : 'player',
        team: smaller(this.sizes(), this.options.random),
        client,
        gone: 0,
        left: false,
        pet: this.freePet(),
        quiet: 0,
      };
      this.members.set(member.id, member);
    }
    member.client = client;
    member.gone = 0;
    this.idle = 0;
    if (member.kind === 'screen' && !this.members.has(this.host)) this.host = member.id;

    client.send({
      type: 'joined',
      code: this.code,
      you: member.id,
      token: member.token,
      kind: member.kind,
      addresses: member.kind === 'screen' ? (this.options.addresses ?? []) : [],
    });
    this.send();
    return member.id;
  }

  /** The connection dropped. The player may come back. */
  disconnect(id: number, client: Client): void {
    const member = this.members.get(id);
    // An older connection closing must not disturb the one that replaced it.
    if (!member || member.client !== client) return;
    member.client = null;
    this.send();
  }

  leave(id: number): void {
    const member = this.members.get(id);
    if (!member) return;
    // A player in a match is kept on the books until it ends, so the results make sense.
    if (this.match && member.kind === 'player') {
      member.left = true;
      member.client = null;
      member.gone = GRACE;
    } else this.members.delete(id);
    if (id === this.host) this.passHost();
    this.send();
  }

  receive(id: number, message: ClientMessage): void {
    const member = this.members.get(id);
    if (!member) return;
    switch (message.type) {
      case 'leave':
        return this.leave(id);
      case 'settings':
      case 'shuffle':
      case 'move':
      case 'start':
      case 'test':
      case 'next':
        return this.control(member, message);
      case 'pet':
        return this.choosePet(member, message.pet);
      case 'cheer':
        return this.cheer(member);
      case 'progress':
        return this.progress(member, message.score);
      case 'result':
        return this.result(member, message.input);
    }
  }

  /** Advances the room by `seconds`. */
  tick(seconds: number): void {
    let connected = 0;
    for (const member of [...this.members.values()]) {
      member.quiet = Math.max(0, member.quiet - seconds);
      if (member.client) {
        connected++;
        continue;
      }
      const before = member.gone;
      member.gone += seconds;
      if (before < GRACE && member.gone >= GRACE) {
        // In the lobby the place is freed. In a match it is kept for their return.
        if (!this.match) this.leave(member.id);
        else if (member.id === this.host) this.passHost();
        this.send();
      }
    }
    this.idle = connected ? 0 : this.idle + seconds;

    const match = this.match;
    if (!match) return;
    // With nobody left to play, there is no match to carry on with.
    if (![...this.members.values()].some((m) => m.kind === 'player' && this.here(m.id))) return this.close();

    match.left -= seconds;
    match.sinceSent += seconds;
    if (match.phase === 'play' && this.allSent(match)) return this.finishRound(match);
    if (match.left <= 0) return this.timeUp(match);
    const whole = Math.ceil(this.shownLeft(match));
    if (whole !== match.shown || (match.dirty && match.sinceSent >= LIVE_EVERY)) this.send();
  }

  // ---- A player's own choices -------------------------------------------------

  private choosePet(member: Member, pet: number): void {
    if (member.kind !== 'player' || !isChoice(pet) || member.pet === pet) return;
    member.pet = pet;
    this.send();
  }

  private cheer(member: Member): void {
    if (member.kind !== 'player' || member.quiet > 0) return;
    member.quiet = CHEER_EVERY;
    for (const screen of this.members.values()) {
      if (screen.kind === 'screen') screen.client?.send({ type: 'cheer', player: member.id });
    }
  }

  // ---- The host's controls ----------------------------------------------------

  private control(member: Member, message: ClientMessage): void {
    if (member.id !== this.host) return this.error(member, 'Only the host screen can do that.');
    if (message.type === 'next') {
      if (this.match) this.timeUp(this.match);
      return;
    }
    if (message.type === 'test') {
      // From the lobby, or again from the results of the test just played.
      if (this.match && !(this.match.test && this.match.phase === 'score')) return;
      this.match = null;
      return this.start(member, message.game);
    }
    if (this.match) return;
    if (message.type === 'settings') {
      const given = parseSettings(message.settings);
      if (!given) return;
      const before = this.settings.teams;
      this.settings = { ...this.settings, ...given };
      // A different number of teams means dealing everyone out again.
      if (this.settings.teams !== before) this.deal();
    } else if (message.type === 'shuffle') {
      this.deal();
    } else if (message.type === 'move') {
      const player = this.members.get(message.player);
      if (!player || player.kind !== 'player') return;
      player.team = (player.team + 1) % this.settings.teams;
    } else return this.start(member);
    this.send();
  }

  /** Starts a match, or with `only` a test round of that one game. */
  private start(host: Member, only?: GameId): void {
    for (const other of [...this.members.values()]) if (other.kind === 'player' && !other.client) this.members.delete(other.id);
    const players = this.players();
    const test = only !== undefined;
    const count = this.settings.teams;
    const sizes = this.sizes();
    const short = test ? players.length === 0 : players.length < Math.max(MIN_PLAYERS, count) || sizes.includes(0);
    if (short) {
      this.error(host, test ? 'Someone needs to join before a test round.' : `Each team needs at least one player (${Math.max(MIN_PLAYERS, count)} in all).`);
      // A test that was being repeated is over, so everyone returns to the lobby.
      return this.send();
    }
    const match: Match = {
      phase: 'intro',
      left: INTRO_SECONDS,
      round: 0,
      rounds: test ? 1 : this.settings.rounds,
      at: 0,
      order: test ? [only] : this.plan(),
      test,
      game: 'tap',
      seed: 0,
      puzzle: null,
      people: new Set(),
      live: new Map(),
      raw: new Map(),
      totals: new Map(players.map((p) => [p.id, 0])),
      teams: count,
      teamTotals: Array(count).fill(0),
      teamLast: Array(count).fill(null),
      result: null,
      final: null,
      shown: -1,
      sinceSent: 0,
      dirty: false,
    };
    this.match = match;
    // A test does not count as having played a game.
    if (!test) this.recent = [];
    this.beginRound(match);
  }

  // ---- A round ----------------------------------------------------------------

  /** The rounds of a new match: the chosen games, and the special round if it is on. */
  private plan(): GameId[] {
    const { random } = this.options;
    const order = lineup(this.settings.rounds, random, this.recent, this.settings.games);
    return this.settings.surprise ? withSpecial(order, random) : order;
  }

  private beginRound(match: Match): void {
    match.at++;
    match.game = match.order[match.at - 1];
    const special = match.game === SPECIAL_ID && !match.test;
    if (!special) match.round++;
    if (!match.test && !special) this.recent.push(match.game);
    match.seed = Math.floor(this.options.random() * 2 ** 31);
    match.puzzle = GAMES[match.game].make(match.seed, match.teams);
    match.people = new Set(this.players().filter((m) => this.here(m.id)).map((m) => m.id));
    match.live.clear();
    match.raw.clear();
    match.result = null;
    this.enter(match, 'intro', GAMES[match.game].special?.intro ?? INTRO_SECONDS);
  }

  private timeUp(match: Match): void {
    switch (match.phase) {
      case 'intro':
        return this.enter(match, 'play', GAMES[match.game].seconds + SUBMIT_GRACE);
      case 'play':
        return this.finishRound(match);
      case 'score':
        // A test has no winner to announce.
        if (match.test) return this.close();
        return match.at < match.order.length ? this.beginRound(match) : this.finish(match);
      case 'final':
        return this.close();
    }
  }

  private enter(match: Match, phase: Match['phase'], seconds: number): void {
    match.phase = phase;
    match.left = seconds;
    this.send();
  }

  /** What a phone reports, so far, as the room's own idea of the player's score. */
  private progress(member: Member, score: number): void {
    const match = this.match;
    if (!match || match.phase !== 'play' || !match.people.has(member.id) || match.raw.has(member.id)) return;
    match.live.set(member.id, Math.min(score, GAMES[match.game].max));
    match.dirty = true;
  }

  /** A player's finished game. The room scores it again, and ignores the phone's claim. */
  private result(member: Member, input: unknown): void {
    const match = this.match;
    if (!match || match.phase !== 'play' || !match.people.has(member.id) || match.raw.has(member.id)) return;
    const game = GAMES[match.game];
    const clean = game.clean(input);
    if (clean === null) return;
    const raw = Math.min(Math.max(game.score(match.puzzle, clean, member.team), 0), game.max);
    match.raw.set(member.id, raw);
    match.live.set(member.id, raw);
    match.dirty = true;
    if (this.allSent(match)) this.finishRound(match);
  }

  private allSent(match: Match): boolean {
    return [...match.people].every((id) => !this.here(id) || match.raw.has(id));
  }

  private finishRound(match: Match): void {
    const game = GAMES[match.game];
    const scores: number[][] = Array.from({ length: match.teams }, () => []);
    const players: RoundResult['players'] = [];
    for (const id of match.people) {
      const member = this.members.get(id);
      if (!member) continue;
      // Someone whose result never came counts for what the phone had reported.
      const raw = match.raw.get(id) ?? match.live.get(id) ?? 0;
      const earned = points(game, raw);
      players.push({ id, points: earned, raw });
      match.totals.set(id, Math.round(((match.totals.get(id) ?? 0) + earned) * 10) / 10);
      if (this.here(id)) scores[member.team]?.push(earned);
    }
    const teams = scores.map(teamScore);
    match.teamTotals = match.teamTotals.map((total, t) => Math.round((total + teams[t]) * 10) / 10);
    match.teamLast = teams;
    players.sort((a, b) => b.points - a.points);
    match.result = { game: match.game, teams, players, best: players[0]?.points ? players[0].id : null };
    this.enter(match, 'score', match.test ? TEST_SCORE_SECONDS : SCORE_SECONDS);
  }

  private finish(match: Match): void {
    const top = leaders(match.teamTotals);
    const mvps = [...match.totals]
      .map(([id, total]) => ({ id, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, MVPS);
    match.final = { winner: top.length === 1 ? top[0] : null, totals: match.teamTotals, mvps };
    this.enter(match, 'final', FINAL_SECONDS);
  }

  /** The match is over: everyone goes back to the lobby. */
  private close(): void {
    this.match = null;
    for (const member of [...this.members.values()]) {
      if (member.left || (member.kind === 'player' && !member.client && member.gone >= GRACE)) this.members.delete(member.id);
    }
    if (!this.members.has(this.host)) this.passHost();
    this.send();
  }

  // ---- Telling everyone -------------------------------------------------------

  /** Seconds left to show: in `play`, the time to send results is not counted. */
  private shownLeft(match: Match): number {
    return Math.max(0, match.phase === 'play' ? match.left - SUBMIT_GRACE : match.left);
  }

  private send(): void {
    const match = this.match;
    const live = (id: number) => {
      if (!match || match.phase !== 'play') return 0;
      return points(GAMES[match.game], match.raw.get(id) ?? match.live.get(id) ?? 0);
    };
    const players = this.players().map((m): RushPlayer => ({
      id: m.id,
      name: m.name,
      pet: m.pet,
      team: m.team,
      here: this.here(m.id),
      playing: match?.people.has(m.id) ?? false,
      total: match?.totals.get(m.id) ?? 0,
      submitted: match?.raw.has(m.id) ?? false,
      live: live(m.id),
    }));
    const count = match?.teams ?? this.settings.teams;
    const liveTeam = (team: Team) =>
      teamScore(players.filter((p) => p.team === team && p.playing && p.here).map((p) => p.live));
    if (match) {
      match.shown = Math.ceil(this.shownLeft(match));
      match.sinceSent = 0;
      match.dirty = false;
    }
    const message: ServerMessage = {
      type: 'state',
      phase: match?.phase ?? 'lobby',
      left: match ? match.shown : 0,
      round: match?.round ?? 0,
      rounds: match?.rounds ?? this.settings.rounds,
      test: match?.test ?? false,
      game: match ? match.game : null,
      seed: match?.seed ?? 0,
      host: this.host,
      settings: this.settings,
      minPlayers: MIN_PLAYERS,
      players,
      teams: Array.from({ length: count }, (_, t) => ({
        total: match?.teamTotals[t] ?? 0,
        last: match?.teamLast[t] ?? null,
        live: liveTeam(t),
      })),
      result: match?.result ?? null,
      final: match?.final ?? null,
    };
    for (const member of this.members.values()) member.client?.send(message);
  }

  // ---- Small helpers ----------------------------------------------------------

  private players(): Member[] {
    return [...this.members.values()].filter((m) => m.kind === 'player');
  }

  /** A random pet nobody has taken yet, or any if they are all taken. */
  private freePet(): number {
    const taken = new Set(this.players().map((m) => m.pet));
    const free = CHOICES.filter((pet) => !taken.has(pet));
    const from = free.length ? free : CHOICES;
    return from[Math.floor(this.options.random() * from.length)];
  }

  /** How many players are in each team. */
  private sizes(): number[] {
    const players = this.players();
    return Array.from({ length: this.settings.teams }, (_, t) => players.filter((p) => p.team === t).length);
  }

  /** Deals every player out into the teams again, evenly. */
  private deal(): void {
    const teams = deal(this.players().map((m) => m.id), this.options.random, this.settings.teams);
    for (const [id, team] of teams) this.members.get(id)!.team = team;
  }

  /** Whether this member is still taking part, allowing for a short dropout. */
  private here(id: number): boolean {
    const member = this.members.get(id);
    return member !== undefined && !member.left && (member.client !== null || member.gone < GRACE);
  }

  private passHost(): void {
    const next = [...this.members.values()].find((m) => m.kind === 'screen' && m.client);
    this.host = next?.id ?? 0;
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
