// Room codes, the host code and routing for any "party" game: a hub keeps the
// list of rooms and sends each connection's messages to its room. A game supplies
// its room class and its message checker; everything else is shared.

/** Letters and digits that are hard to confuse when read aloud. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 20;
/** Seconds an empty room is kept, so a refresh does not lose it. */
export const EMPTY_ROOM_LIFE = 60;
/** Wrong codes and passwords allowed, from everyone together, before a pause. */
export const MAX_MISSES = 30;
/** Seconds after the last counted wrong guess until the count starts again. */
export const MISS_PAUSE = 60;

const TOO_MANY = 'Too many wrong codes. Wait a minute.';

/** What every game's server messages must be able to say. */
export type PartyServer = { type: 'unlocked' } | { type: 'error'; message: string; fatal: boolean };

/** The first messages of a connection. Everything after is the game's own. */
export interface Entry {
  type: 'create' | 'join';
  name: string;
  password?: string;
  code?: string;
  token?: string;
  /** What the connection is for, if the game has more than one kind. */
  kind?: string;
}

export interface PartyClient<S> {
  send(message: S): void;
}

/** What a hub needs from a room. */
export interface PartyRoom<C, S> {
  /** Seconds the room has had nobody connected. */
  idle: number;
  /** Returns the new member's id, or null if the room is full. */
  join(client: PartyClient<S>, name: string, token?: string, kind?: string): number | null;
  disconnect(id: number, client: PartyClient<S>): void;
  receive(id: number, message: C): void;
  tick(seconds: number): void;
}

export interface HubOptions<C, R> {
  /** Needed to open a room. Without one, anyone may. */
  password?: string;
  random: () => number;
  codeLength: number;
  /** Checks an untrusted message. Null if it is not valid. */
  parse(data: unknown): C | null;
  makeRoom(code: string): R;
}

export interface Connection {
  /** Handles one decoded message from this connection. */
  message(data: unknown): void;
  closed(): void;
}

/** `S` must be able to carry the `unlocked` and `error` messages of `PartyServer`. */
export class Hub<C extends { type: string }, S extends { type: string }, R extends PartyRoom<C, S>> {
  readonly rooms = new Map<string, R>();

  private misses = 0;
  private pause = 0;

  constructor(private readonly options: HubOptions<C, R>) {}

  connect(client: PartyClient<S>): Connection {
    let seat: { room: R; id: number } | null = null;
    const say = (message: PartyServer) => client.send(message as unknown as S);
    const fail = (message: string) => say({ type: 'error', message, fatal: true });

    return {
      message: (data) => {
        const message = this.options.parse(data);
        if (!message) return;

        if (message.type === 'create' || message.type === 'join') {
          if (seat) return;
          const entry = message as unknown as Entry;
          const code = entry.code ?? '';
          // The host code, typed where a room code goes, shows the host's tools.
          if (entry.type === 'join' && this.isHostCode(code)) {
            if (this.misses >= MAX_MISSES) return fail(TOO_MANY);
            return say({ type: 'unlocked' });
          }
          if (entry.type === 'create') {
            const refusal = this.refusal(entry.password);
            if (refusal) return fail(refusal);
          }
          const room = entry.type === 'create' ? this.createRoom() : this.rooms.get(code);
          if (!room) {
            if (entry.type === 'create') return fail('Too many rooms are open.');
            this.miss();
            return fail('No room has that code.');
          }
          const id = room.join(client, entry.name, entry.type === 'join' ? entry.token : undefined, entry.kind);
          if (id === null) return fail('That room is full.');
          seat = { room, id };
        } else if (seat) {
          seat.room.receive(seat.id, message);
          if (message.type === 'leave') seat = null;
        }
      },
      closed: () => {
        seat?.room.disconnect(seat.id, client);
        seat = null;
      },
    };
  }

  private isHostCode(code: string): boolean {
    return code.toUpperCase() === this.options.password?.toUpperCase();
  }

  /** Counts a wrong guess, which slows down anyone trying code after code. */
  private miss(): void {
    this.misses++;
    this.pause = MISS_PAUSE;
  }

  /** Why this password may not open rooms, if it may not. */
  private refusal(password: string | undefined): string | undefined {
    if (this.options.password === undefined) return undefined;
    if (this.misses >= MAX_MISSES) return TOO_MANY;
    if (password !== undefined && this.isHostCode(password)) return undefined;
    this.miss();
    return 'Wrong password.';
  }

  /** Advances every room by `seconds`. */
  tick(seconds: number): void {
    this.pause -= seconds;
    if (this.pause <= 0) this.misses = 0;
    for (const [code, room] of this.rooms) {
      room.tick(seconds);
      if (room.idle > EMPTY_ROOM_LIFE) this.rooms.delete(code);
    }
  }

  private createRoom(): R | undefined {
    if (this.rooms.size >= MAX_ROOMS) return undefined;
    let code: string;
    do {
      code = Array.from(
        { length: this.options.codeLength },
        () => ALPHABET[Math.floor(this.options.random() * ALPHABET.length)],
      ).join('');
    } while (this.rooms.has(code));
    const room = this.options.makeRoom(code);
    this.rooms.set(code, room);
    return room;
  }
}
