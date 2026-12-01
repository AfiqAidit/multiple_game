// Keeps the list of rooms and routes each connection to its room.
import { CODE_LENGTH, parseClientMessage } from './protocol';
import { Room, type Client, type RoomOptions } from './room';

/** Letters and digits that are hard to confuse when read aloud. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 20;
/** Seconds an empty room is kept, so a refresh does not lose it. */
export const EMPTY_ROOM_LIFE = 60;

export interface Connection {
  /** Handles one decoded message from this connection. */
  message(data: unknown): void;
  closed(): void;
}

export class Hub {
  readonly rooms = new Map<string, Room>();

  constructor(private readonly options: RoomOptions) {}

  connect(client: Client): Connection {
    let seat: { room: Room; id: number } | null = null;
    const fail = (message: string) => client.send({ type: 'error', message, fatal: true });

    return {
      message: (data) => {
        const message = parseClientMessage(data);
        if (!message) return;

        if (message.type === 'create' || message.type === 'join') {
          if (seat) return;
          const room = message.type === 'create' ? this.createRoom() : this.rooms.get(message.code);
          if (!room) return fail(message.type === 'create' ? 'Too many rooms are open.' : 'No room has that code.');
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

  /** Advances every room by one tick. */
  tick(): void {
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
