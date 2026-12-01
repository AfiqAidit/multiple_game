// Keeps the list of rooms and routes each connection to its room.
import { TICK } from '../sim/constants';
import { CODE_LENGTH, parseClientMessage } from './protocol';
import { Room, type Client, type RoomOptions } from './room';

/** Letters and digits that are hard to confuse when read aloud. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 20;
/** Seconds an empty room is kept, so a refresh does not lose it. */
export const EMPTY_ROOM_LIFE = 60;
/** Wrong codes and passwords allowed, from everyone together, before a pause. */
export const MAX_MISSES = 30;
/** Seconds after the last counted wrong password until the count starts again. */
export const MISS_PAUSE = 60;

const TOO_MANY = 'Too many wrong codes. Wait a minute.';

export interface HubOptions extends RoomOptions {
  /** Needed to open a room. Without one, anyone may. */
  password?: string;
}

export interface Connection {
  /** Handles one decoded message from this connection. */
  message(data: unknown): void;
  closed(): void;
}

export class Hub {
  readonly rooms = new Map<string, Room>();

  private misses = 0;
  private pause = 0;

  constructor(private readonly options: HubOptions) {}

  connect(client: Client): Connection {
    let seat: { room: Room; id: number } | null = null;
    const fail = (message: string) => client.send({ type: 'error', message, fatal: true });

    return {
      message: (data) => {
        const message = parseClientMessage(data);
        if (!message) return;

        if (message.type === 'create' || message.type === 'join') {
          if (seat) return;
          // The host code, typed where a room code goes, shows the host's tools.
          if (message.type === 'join' && this.isHostCode(message.code)) {
            if (this.misses >= MAX_MISSES) return fail(TOO_MANY);
            return client.send({ type: 'unlocked' });
          }
          if (message.type === 'create') {
            const refusal = this.refusal(message.password);
            if (refusal) return fail(refusal);
          }
          const room = message.type === 'create' ? this.createRoom() : this.rooms.get(message.code);
          if (!room) {
            if (message.type === 'create') return fail('Too many rooms are open.');
            this.miss();
            return fail('No room has that code.');
          }
          const id = room.join(client, message.name, message.type === 'join' ? message.token : undefined);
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

  /** Advances every room by one tick. */
  tick(): void {
    this.pause -= TICK;
    if (this.pause <= 0) this.misses = 0;
    for (const [code, room] of this.rooms) {
      room.tick();
      if (room.idle > EMPTY_ROOM_LIFE) this.rooms.delete(code);
    }
  }

  private createRoom(): Room | undefined {
    if (this.rooms.size >= MAX_ROOMS) return undefined;
    let code: string;
    do {
      code = Array.from(
        { length: CODE_LENGTH },
        () => ALPHABET[Math.floor(this.options.random() * ALPHABET.length)],
      ).join('');
    } while (this.rooms.has(code));
    const room = new Room(code, this.options);
    this.rooms.set(code, room);
    return room;
  }
}
