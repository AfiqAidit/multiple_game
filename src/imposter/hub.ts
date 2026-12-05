// The imposter game's rooms: the shared hub with this game's room and messages.
import { Hub as PartyHub } from '../party/hub';
import { CODE_LENGTH, parseClientMessage, type ClientMessage, type ServerMessage } from './protocol';
import { Room, type RoomOptions } from './room';

export { EMPTY_ROOM_LIFE, MAX_MISSES, MISS_PAUSE, type Connection } from '../party/hub';

export interface HubOptions extends RoomOptions {
  /** Needed to open a room. Without one, anyone may. */
  password?: string;
}

export class Hub extends PartyHub<ClientMessage, ServerMessage, Room> {
  constructor(options: HubOptions) {
    super({
      password: options.password,
      random: options.random,
      codeLength: CODE_LENGTH,
      parse: parseClientMessage,
      makeRoom: (code) => new Room(code, options),
    });
  }
}
