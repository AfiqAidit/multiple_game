// One room: its players, its lobby and the round being played. It has no network
// or browser code, so the server uses it for real games and the browser uses it
// for practice.
import { flee } from '../forest/flee';
import { createGame, stepGame, useSpot, type Actor, type Game, type Role } from '../forest/game';
import { START } from '../forest/layout';
import {
  DEFAULT_HUNGER,
  drain,
  EAT_SECONDS,
  eat,
  feed,
  grow,
  mushroomNear,
  mushroomsOf,
  plantGarden,
  ROUND_SECONDS,
  type Garden,
} from '../forest/hunger';
import { DURATION, FLEEING, keepClear, STAND, turnBetween, headingTowards, type Intent } from '../forest/mover';
import { direction, EYE_HEIGHT, traceShot, type Point, type Target } from '../forest/shooting';
import { TICK } from './tick';
import {
  ACTIVITIES,
  DOWN,
  MAX_HUNTERS,
  RELOAD,
  type ActorState,
  type ClientMessage,
  type EndReason,
  type ServerMessage,
  type Settings,
  type Use,
  type Vector,
} from './protocol';
import { hunterCount, roundPoints, Scoreboard, winnerOf } from './scores';

export const MAX_PLAYERS = 20;
export { MAX_HUNTERS };
/** Ticks between updates sent to players: 20 a second. */
export const SNAPSHOT_EVERY = 3;
/** Seconds a dropped player keeps their place before the game moves on. */
export const GRACE = 15;
/** Seconds without news after which a player's character stops moving. */
const INPUT_TIMEOUT = 0.6;
export const BOLTS = 5;
export { RELOAD };
/**
 * Seconds at the start in which nobody can shoot, so that deer players can get
 * into the game before standing still gives them away.
 */
export const HEAD_START = 20;
/** Seconds the round carries on after the deciding shot, so everyone sees it. */
export const END_DELAY = 3;
/** Seconds hunters must survive once every bolt is gone. */
export const CHASE_SECONDS = 60;
/** How close a deer must be to knock a hunter down by galloping into them. */
export const GALLOP_REACH = 1.4;
/** How close for a headbutt. */
export const HEADBUTT_REACH = 2.1;
/** How far a knocked-down hunter is thrown, in metres. */
export const KNOCKBACK = 1.8;
/** How far to either side of a deer's nose a hunter can be and still be hit, in radians. */
const TACKLE_ANGLE = 1.2;
/** The furthest back in time a shot is judged, to allow for network delay. */
export const MAX_REWIND = 0.5;

export interface Client {
  send(message: ServerMessage): void;
}

export interface RoomOptions {
  random: () => number;
  /** A hard-to-guess string, used to take a place back after reconnecting. */
  token: () => string;
  addresses?: string[];
  npcHunters?: number;
  /** Allows a round of hunters only, for practising the hunter's view. */
  allowNoDeer?: boolean;
  /** Allows a round with no hunting players, for practising as a deer. */
  allowNoHunter?: boolean;
  headStart?: number;
  /** Gives the only player this role every round, for practising. */
  soloRole?: Role;
  /** Starts straight into the chase, against computer hunters who run away. */
  chasePractice?: boolean;
}

interface Member {
  id: number;
  token: string;
  name: string;
  role: Role;
  client: Client | null;
  /** Seconds since the connection dropped. */
  gone: number;
  /** Settles who hunts first among players who have waited equally. */
  tiebreak: number;
}

interface Seat {
  memberId: number;
  name: string;
  role: Role;
  actor: Actor;
  /** A deer's hunger bar, from 1 (full) to 0 (starved). */
  hunger: number;
  /** Mushrooms eaten. */
  meals: number;
  held: Intent;
  quiet: number;
  use?: Use;
  /** A deer who has been shot or starved, or a hunter who has been knocked down. */
  out: boolean;
  /** Set for one tick when a deer presses headbutt during the chase. */
  charge?: boolean;
  bolts: number;
  reload: number;
  catches: number;
  /** Hunters this deer has knocked down. */
  knockdowns: number;
  shot?: { yaw: number; pitch: number; at: number };
}

/** Where everyone was at one moment, kept briefly to judge shots. */
interface Moment {
  time: number;
  /** Null for characters that cannot be hit. */
  deer: (Target | null)[];
  places: { x: number; z: number }[];
}

interface Round {
  game: Game;
  seats: Seat[];
  ticks: number;
  left: number;
  history: Moment[];
  garden: Garden;
  /** Set once the hunters are out of bolts: seconds they still have to survive. */
  chase?: number;
  /** Set once a shot or a knockdown has decided the round. */
  over?: { reason: EndReason; wait: number };
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export class Room {
  /** Seconds the room has had nobody connected. */
  idle = 0;
  private readonly members = new Map<number, Member>();
  private nextId = 1;
  private host = 0;
  private round: Round | null = null;
  private readonly board = new Scoreboard();
  private settings: Settings = { hunters: 0, hunger: DEFAULT_HUNGER };
  /** The hunters the host chose for the next round, or null to choose at random. */
  private picks: Set<number> | null = null;

  constructor(
    readonly code: string,
    private readonly options: RoomOptions,
  ) {}

  get playing(): boolean {
    return this.round !== null;
  }

  /**
   * Adds a player, or gives back their place if the token matches. Returns their
   * id, or null if the room is full.
   */
  join(client: Client, name: string, token?: string): number | null {
    let member = token ? [...this.members.values()].find((m) => m.token === token) : undefined;
    if (member) {
      member.client?.send({ type: 'error', message: 'Opened in another tab.', fatal: true });
    } else {
      if (this.members.size >= MAX_PLAYERS) return null;
      member = {
        id: this.nextId++,
        token: this.options.token(),
        name: this.unique(name),
        role: 'deer',
        client,
        gone: 0,
        tiebreak: this.options.random(),
      };
      this.board.add(member.name, this.names());
      this.members.set(member.id, member);
    }
    member.client = client;
    member.gone = 0;
    this.idle = 0;
    if (!this.members.has(this.host)) this.host = member.id;

    client.send({
      type: 'joined',
      code: this.code,
      you: member.id,
      token: member.token,
      addresses: this.options.addresses ?? [],
    });
    this.sendLobby();

    const seat = this.round?.seats.find((s) => s.memberId === member.id);
    if (seat) {
      seat.actor.controlled = !seat.out;
      seat.held = STAND;
      this.sendStart(member, seat);
    }
    return member.id;
  }

  /** The connection dropped. The player may come back. */
  disconnect(id: number, client: Client): void {
    const member = this.members.get(id);
    // An older connection closing must not disturb the one that replaced it.
    if (!member || member.client !== client) return;
    member.client = null;
    // The computer takes over, so a hunter cannot tell that anyone dropped.
    const seat = this.round?.seats.find((s) => s.memberId === id);
    if (seat) seat.actor.controlled = false;
    this.sendLobby();
  }

  leave(id: number): void {
    if (!this.members.delete(id)) return;
    this.picks?.delete(id);
    const seat = this.round?.seats.find((s) => s.memberId === id);
    if (seat) seat.actor.controlled = false;
    if (id === this.host) this.passHost();
    this.sendLobby();
  }

  receive(id: number, message: ClientMessage): void {
    const member = this.members.get(id);
    if (!member) return;

    if (message.type === 'leave') {
      this.leave(id);
    } else if (
      message.type === 'settings' ||
      message.type === 'pick' ||
      message.type === 'shuffle' ||
      message.type === 'reset-scores'
    ) {
      if (this.round) return;
      if (id !== this.host) {
        this.error(member, 'Only the host can change that.');
        return;
      }
      if (message.type === 'settings') {
        this.settings = { hunters: message.hunters, hunger: message.hunger };
      } else if (message.type === 'pick') {
        if (!this.pick(member, message.player)) return;
      } else if (message.type === 'shuffle') {
        this.picks = null;
        for (const other of this.members.values()) other.tiebreak = this.options.random();
      } else {
        this.board.reset(this.names());
      }
      this.sendLobby();
    } else if (message.type === 'start') {
      this.start(member);
    } else if (message.type === 'shoot') {
      const seat = this.round?.seats.find((s) => s.memberId === id);
      if (seat?.role === 'hunter') seat.shot = message;
    } else if (message.type === 'input') {
      const seat = this.round?.seats.find((s) => s.memberId === id);
      if (!seat) return;
      const hunter = seat.role === 'hunter';
      // Only hunters may strafe: a deer moving sideways would stand out.
      seat.held = { x: message.x, z: message.z, run: message.run, face: hunter ? message.face : undefined };
      seat.quiet = 0;
      if (message.use && !hunter) seat.use = message.use;
    }
  }

  /** Advances the room by one tick. */
  tick(): void {
    let connected = 0;
    for (const member of [...this.members.values()]) {
      if (member.client) {
        connected++;
        continue;
      }
      const before = member.gone;
      member.gone += TICK;
      if (before < GRACE && member.gone >= GRACE) {
        // In the lobby the place is freed. Mid-round it is kept for their return.
        if (!this.round) this.leave(member.id);
        else if (member.id === this.host) {
          this.passHost();
          this.sendLobby();
        }
      }
    }
    this.idle = connected ? 0 : this.idle + TICK;
    if (this.round) this.advance(this.round);
  }

  private start(member: Member): void {
    if (this.round) return;
    if (member.id !== this.host) {
      this.error(member, 'Only the host can start the round.');
      return;
    }
    for (const other of [...this.members.values()]) if (!other.client) this.members.delete(other.id);
    const players = [...this.members.values()];
    const solo = this.options.soloRole !== undefined;
    if (!solo && players.length < 2) {
      this.error(member, 'A round needs at least 2 players.');
      return;
    }
    this.assignRoles();
    if (!this.options.allowNoDeer && !players.some((m) => m.role === 'deer')) {
      this.error(member, 'At least one player must be a deer.');
      return;
    }
    if (!this.options.allowNoHunter && !players.some((m) => m.role === 'hunter')) {
      this.error(member, 'At least one player must be a hunter.');
      return;
    }

    const { random } = this.options;
    const game = createGame({
      roles: players.map((m) => m.role),
      npcHunters: this.options.npcHunters,
      seed: 1 + Math.floor(random() * 2147483000),
    });
    const seats = players.map(
      (m, i): Seat => ({
        memberId: m.id,
        name: m.name,
        role: m.role,
        actor: game.seats[i],
        hunger: 1,
        meals: 0,
        held: STAND,
        quiet: 0,
        out: false,
        bolts: m.role === 'hunter' ? BOLTS : 0,
        reload: 0,
        catches: 0,
        knockdowns: 0,
      }),
    );
    const deerPlayers = players.filter((m) => m.role === 'deer').length;
    this.round = { game, seats, ticks: 0, left: ROUND_SECONDS, history: [], garden: plantGarden(game.forest, random, deerPlayers) };
    if (this.options.chasePractice) this.setUpChase(this.round);
    this.remember(this.round);
    this.sendLobby();
    players.forEach((m, i) => this.sendStart(m, seats[i]));
    this.sendState(this.round);
  }

  private advance(round: Round): void {
    const { game, seats } = round;
    for (const seat of seats) {
      seat.reload = Math.max(seat.reload - TICK, 0);
      if (seat.shot) this.shoot(round, seat, seat.shot);
      seat.shot = undefined;
    }

    const intents = new Map<Actor, Intent>();
    for (const seat of seats) {
      seat.quiet += TICK;
      let intent = seat.quiet > INPUT_TIMEOUT ? { ...STAND, face: seat.held.face } : seat.held;
      if (seat.use) {
        seat.charge = seat.use === 'headbutt';
        const use =
          seat.use === 'use'
            ? useSpot(game.forest, seat.actor.mover, mushroomsOf(game.forest, round.garden))
            : { activity: seat.use };
        intent = { ...intent, ...use };
        seat.use = undefined;
      }
      intents.set(seat.actor, intent);
    }
    if (this.options.chasePractice) {
      const deer = seats.filter((s) => s.role === 'deer').map((s) => s.actor.mover);
      for (const actor of this.computerHunters(round)) {
        actor.controlled = true;
        intents.set(actor, flee(game.forest, actor.mover, deer));
      }
    }
    stepGame(game, intents, TICK);
    // Once the chase starts only the chase decides the round.
    if (!round.over && round.chase === undefined) this.feed(round);
    if (!round.over && round.chase !== undefined) this.tackle(round);
    for (const seat of seats) seat.charge = false;
    round.ticks++;
    round.left = Math.max(round.left - TICK, 0);
    if (round.chase !== undefined && !round.over) round.chase = Math.max(round.chase - TICK, 0);
    this.remember(round);

    if (round.over) {
      round.over.wait -= TICK;
      if (round.over.wait <= 0) return this.finish(round, round.over.reason);
    } else {
      const next = this.verdict(round);
      if (next === 'chase') this.startChase(round);
      // After a deciding shot or knockdown, give everyone a moment to see it.
      else if (next === 'caught' || next === 'hunted-down' || next === 'out-of-bolts') {
        round.over = { reason: next, wait: END_DELAY };
      } else if (next) return this.finish(round, next);
    }
    if (round.ticks % SNAPSHOT_EVERY === 0) this.sendState(round);
  }

  /** What happens next: the round ends, the chase begins, or neither. */
  private verdict(round: Round): EndReason | 'chase' | undefined {
    const chasing = round.chase !== undefined;
    const deer = round.seats.filter((s) => s.role === 'deer');
    if (deer.length > 0) {
      if (!deer.some((s) => !s.out && this.here(s))) {
        if (chasing) return 'survived';
        return deer.some((s) => s.out) ? 'caught' : 'abandoned';
      }
    }
    const hunters = round.seats.filter((s) => s.role === 'hunter');
    if (this.options.chasePractice) {
      if (round.game.actors.every((a) => a.look !== 'hunter' || a.down)) return 'hunted-down';
      return round.chase! <= 0 ? 'survived' : undefined;
    }
    if (hunters.length > 0) {
      if (!hunters.some((s) => !s.out && this.here(s))) {
        return hunters.some((s) => s.out) ? 'hunted-down' : 'hunters-left';
      }
      if (chasing) return round.chase! <= 0 ? 'survived' : undefined;
      if (this.boltsLeft(round) === 0) return deer.length > 0 ? 'chase' : 'out-of-bolts';
    }
    // Deer win by lasting the whole round. With no deer players it is only practice.
    if (round.left > 0) return undefined;
    return deer.length > 0 ? 'lasted' : 'time';
  }

  /** Hunger and mushrooms: everyone gets hungrier, and a deer beside a mushroom eats it. */
  private feed(round: Round): void {
    const { forest } = round.game;
    grow(round.garden, forest, TICK, this.options.random);
    for (const seat of round.seats) {
      if (seat.role !== 'deer' || seat.out || !seat.actor.controlled || !this.here(seat)) continue;
      seat.hunger = drain(seat.hunger, TICK, this.settings.hunger);
      const { mover } = seat.actor;
      if (mover.activity === 'graze' && DURATION.graze - mover.activityLeft >= EAT_SECONDS) {
        const growing = mushroomsOf(forest, round.garden);
        const index = mushroomNear(growing, mover);
        if (index >= 0) {
          eat(round.garden, round.garden.growing[index]);
          seat.hunger = feed(seat.hunger);
          seat.meals++;
          // Computer deer never eat mushrooms, so hunters are told where one was eaten.
          for (const other of round.seats) {
            if (other.role === 'hunter') {
              this.members.get(other.memberId)?.client?.send({ type: 'crunch', x: round2(mover.x), z: round2(mover.z) });
            }
          }
        }
      }
      if (seat.hunger <= 0) {
        seat.out = true;
        this.fell(seat.actor);
        this.broadcast({ type: 'starved', name: seat.name, at: [round2(mover.x), 1, round2(mover.z)] });
      }
    }
  }

  private startChase(round: Round): void {
    round.chase = CHASE_SECONDS;
    for (const actor of round.game.actors) {
      if (actor.look === 'hunter') actor.mover.species = FLEEING;
    }
  }

  private computerHunters(round: Round): Actor[] {
    const people = new Set(round.seats.map((s) => s.actor));
    return round.game.actors.filter((a) => a.look === 'hunter' && !people.has(a) && !a.down);
  }

  /** Puts each player's deer a short run from a computer hunter, facing them. */
  private setUpChase(round: Round): void {
    this.startChase(round);
    const [hunter] = this.computerHunters(round);
    if (!hunter) return;
    // A little slower than in a real round, to make learning the charge easier.
    hunter.mover.species = { ...FLEEING, run: 4.8 };
    Object.assign(hunter.mover, { x: START.x, z: START.z });
    round.seats.forEach((seat, i) => {
      Object.assign(seat.actor.mover, { x: START.x + i * 1.5, z: START.z - 8, heading: Math.PI });
    });
  }

  /** Deer knock hunters down by galloping into them, or with a headbutt up close. */
  private tackle(round: Round): void {
    for (const deer of round.seats) {
      if (deer.role !== 'deer' || deer.out || !deer.actor.controlled) continue;
      const { mover } = deer.actor;
      const galloping = mover.speed > mover.species.walk * 2;
      const reach = deer.charge ? HEADBUTT_REACH : galloping ? GALLOP_REACH : 0;
      if (reach === 0) continue;
      for (const actor of round.game.actors) {
        if (actor.look !== 'hunter' || actor.down) continue;
        const hunter = round.seats.find((s) => s.actor === actor);
        if (hunter && !this.here(hunter)) continue;
        // Computer hunters only take part in chase practice.
        if (!hunter && !this.options.chasePractice) continue;
        const dx = actor.mover.x - mover.x;
        const dz = actor.mover.z - mover.z;
        if (Math.hypot(dx, dz) > reach) continue;
        if (Math.abs(turnBetween(mover.heading, headingTowards(dx, dz))) > TACKLE_ANGLE) continue;
        if (hunter) hunter.out = true;
        deer.knockdowns++;
        const at: Vector = [round2(actor.mover.x), 1, round2(actor.mover.z)];
        this.fell(actor);
        // The hunter is thrown clear and the deer pulls up, so the fall can be seen.
        const length = Math.hypot(dx, dz) || 1;
        actor.mover.x += (dx / length) * KNOCKBACK;
        actor.mover.z += (dz / length) * KNOCKBACK;
        keepClear(actor.mover, round.game.forest.obstacles);
        mover.speed = 0;
        this.broadcast({ type: 'tackle', hunter: hunter?.name ?? 'the hunter', by: deer.name, at });
        // One charge fells one hunter.
        break;
      }
    }
  }

  private fell(actor: Actor): void {
    Object.assign(actor.mover, { speed: 0, activity: null, activityLeft: 0, pending: null });
    actor.down = true;
    actor.controlled = false;
  }

  /** Whether this player is still taking part, allowing for a short dropout. */
  private here(seat: Seat): boolean {
    const member = this.members.get(seat.memberId);
    return member !== undefined && (member.client !== null || member.gone < GRACE);
  }

  private headStartLeft(round: Round): number {
    return Math.max((this.options.headStart ?? HEAD_START) - round.ticks * TICK, 0);
  }

  private boltsLeft(round: Round): number {
    return round.seats.filter((s) => this.here(s)).reduce((sum, s) => sum + s.bolts, 0);
  }

  private remember(round: Round): void {
    const { actors } = round.game;
    round.history.push({
      time: round.ticks * TICK,
      places: actors.map(({ mover }) => ({ x: mover.x, z: mover.z })),
      deer: actors.map(({ look, mover, down }): Target | null => {
        if (down) return null;
        const { x, z, heading, speed, activity, activityLeft } = mover;
        // A hunter can be hit by a friend's bolt, whatever they are doing.
        if (look === 'hunter') return { look, x, z, heading, activity: null, elapsed: 0 };
        const elapsed = activity ? DURATION[activity] - activityLeft : 0;
        return { look, x, z, heading, activity, elapsed, moving: speed > 0.15 };
      }),
    });
    while (round.history.length > MAX_REWIND / TICK + 2) round.history.shift();
  }

  private shoot(round: Round, seat: Seat, aim: NonNullable<Seat['shot']>): void {
    if (round.over || round.chase !== undefined) return;
    if (seat.bolts <= 0 || seat.reload > 0 || this.headStartLeft(round) > 0) return;
    seat.reload = RELOAD;

    // Judge the shot against what the hunter was looking at, a moment ago.
    const now = round.ticks * TICK;
    const seen = Math.max(now - MAX_REWIND, Math.min(aim.at, now));
    const moment = round.history.reduce((best, m) => (Math.abs(m.time - seen) < Math.abs(best.time - seen) ? m : best));

    const { actors, forest } = round.game;
    const shooter = actors.indexOf(seat.actor);
    const from: Point = { ...moment.places[shooter], y: EYE_HEIGHT };
    // Anything already down cannot be hit again, even if it was standing then.
    // A hunter's bolt starts inside their own body, so they cannot be their own target.
    const targets = moment.deer.map((target, i) => (actors[i].down || i === shooter ? null : target));
    const { hit, end } = traceShot(forest, from, direction(aim.yaw, aim.pitch), targets);

    let outcome: 'caught' | 'deer' | 'miss' | 'friend' = 'miss';
    let victim: Seat | undefined;
    if (hit !== null && actors[hit].look === 'hunter') {
      // A friend. They are not hurt, but the bolt is wasted.
      outcome = 'friend';
      victim = round.seats.find((s) => s.actor === actors[hit] && s.role === 'hunter');
    } else if (hit !== null) {
      const actor = actors[hit];
      this.fell(actor);
      // The deer of a player who has gone counts as an ordinary deer.
      victim = round.seats.find((s) => s.actor === actor && this.here(s));
      outcome = victim ? 'caught' : 'deer';
      if (victim) {
        victim.out = true;
        seat.catches++;
      }
    }
    // A bolt that finds a real player comes back. Only mistakes use them up.
    if (outcome !== 'caught') seat.bolts--;
    const point = (p: Point): Vector => [round2(p.x), round2(p.y), round2(p.z)];
    this.broadcast({
      type: 'shot',
      by: seat.name,
      shooter,
      from: point(from),
      to: point(end),
      outcome,
      victim: victim?.name,
    });
  }

  private finish(round: Round, reason: EndReason): void {
    // Show the final state before the result.
    this.sendState(round);
    const winner = winnerOf(reason);
    // A round nobody could win scores nothing and uses up nobody's turn.
    const counts = reason !== 'abandoned';
    const results = round.seats.map((s) => {
      const { role, meals, out, catches, knockdowns } = s;
      const performance = { role, meals, out, catches, knockdowns, present: this.here(s) };
      return {
        name: s.name,
        role,
        meals,
        caught: out,
        catches,
        points: counts ? roundPoints(performance, winner) : 0,
      };
    });
    if (counts) this.board.record(results);
    this.round = null;
    // The next round is random again unless the host chooses once more.
    this.picks = null;
    this.broadcast({ type: 'end', reason, meals: results.reduce((sum, r) => sum + r.meals, 0), results });
    // Free the places of anyone who did not come back during the round.
    for (const member of [...this.members.values()]) {
      if (!member.client && member.gone >= GRACE) this.members.delete(member.id);
    }
    if (!this.members.has(this.host)) this.passHost();
    this.sendLobby();
  }

  private sendStart(member: Member, seat: Seat): void {
    const { game } = this.round!;
    member.client?.send({
      type: 'start',
      looks: game.actors.map((a) => a.look),
      you: game.actors.indexOf(seat.actor),
      role: seat.role,
      // Hunters are named for everyone. Deer players are named only for other deer
      // players, so teammates can recognise each other and hunters never see a name
      // over a deer, which would give the player away.
      names: game.actors.map((actor) => {
        const owner = this.round!.seats.find((s) => s.actor === actor);
        const named = owner && (owner.role === 'hunter' || (seat.role === 'deer' && owner !== seat));
        return named ? owner.name : null;
      }),
    });
  }

  private sendState(round: Round): void {
    const actors = round.game.actors.map(
      ({ mover, down }): ActorState => [
        round2(mover.x),
        round2(mover.z),
        round2(mover.heading),
        round2(mover.speed),
        down ? DOWN : ACTIVITIES.indexOf(mover.activity),
      ],
    );
    const time = round.ticks * TICK;
    const hunting = round.seats.some((s) => s.role === 'hunter');
    const armed = hunting ? this.boltsLeft(round) > 0 : undefined;
    const chase = round2(round.chase ?? 0);
    // The chase is about the hunters, so the mushrooms are gone by then.
    const mushrooms = (chase > 0 ? [] : mushroomsOf(round.game.forest, round.garden)).map(
      (m): [number, number] => [round2(m.x), round2(m.z)],
    );
    const headStart = round2(this.headStartLeft(round));
    for (const seat of round.seats) {
      const own =
        seat.role === 'deer'
          ? {
              deer: {
                hunger: round2(seat.hunger),
                meals: seat.meals,
                activityLeft: round2(seat.actor.mover.activityLeft),
                caught: seat.out,
              },
            }
          : { hunter: { bolts: seat.bolts, reload: round2(seat.reload), down: seat.out } };
      this.members
        .get(seat.memberId)
        ?.client?.send({ type: 'state', time, left: round.left, actors, mushrooms, armed, chase, headStart, ...own });
    }
  }

  /**
   * Sets who hunts next: the host's choice if there is one, otherwise a random
   * draw in which everyone hunts once before anyone hunts twice.
   */
  private assignRoles(): void {
    const { soloRole } = this.options;
    let hunters: (member: Member) => boolean;
    if (soloRole) hunters = () => soloRole === 'hunter';
    else if (this.picks) {
      const picks = this.picks;
      hunters = (member) => picks.has(member.id);
    } else {
      const ready = [...this.members.values()].filter((m) => m.client);
      const chosen = this.board.pickHunters(ready, hunterCount(this.settings.hunters, ready.length));
      hunters = (member) => chosen.has(member.name);
    }
    for (const member of this.members.values()) member.role = hunters(member) ? 'hunter' : 'deer';
  }

  /** The host switches one player. Starts from whoever was due to hunt. */
  private pick(host: Member, player: number): boolean {
    if (!this.members.has(player)) return false;
    const picks = new Set([...this.members.values()].filter((m) => m.role === 'hunter').map((m) => m.id));
    if (picks.has(player)) picks.delete(player);
    else if (picks.size >= MAX_HUNTERS) {
      this.error(host, `There can be only ${MAX_HUNTERS} hunters.`);
      return false;
    } else picks.add(player);
    this.picks = picks;
    return true;
  }

  private names(): string[] {
    return [...this.members.values()].map((m) => m.name);
  }

  private sendLobby(): void {
    // Between rounds the lobby shows who is due to hunt next.
    if (!this.round) this.assignRoles();
    const players = [...this.members.values()].map((m) => ({
      id: m.id,
      name: m.name,
      role: m.role,
      connected: m.client !== null,
      ...this.board.standing(m.name),
    }));
    this.broadcast({
      type: 'lobby',
      players,
      host: this.host,
      playing: this.round !== null,
      settings: this.settings,
      picked: this.picks !== null,
      rounds: this.board.rounds,
      away: this.board.away(this.names()),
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
