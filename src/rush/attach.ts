// Connects the rush rooms to the same web server as the other games, on a
// WebSocket path of their own.
import { randomBytes } from 'node:crypto';
import type { EventEmitter } from 'node:events';
import { attachParty } from '../party/attach';
import { DEFAULT_PASSWORD } from '../server/attach';
import { Hub } from './hub';
import { SOCKET_PATH } from './protocol';

/** Starts the rush game on a web server. Returns a function that stops it. */
export function attachRush(server: Pick<EventEmitter, 'on' | 'off'>, addresses: string[] = []): () => void {
  const hub = new Hub({
    random: () => randomBytes(4).readUInt32BE() / 2 ** 32,
    token: () => randomBytes(16).toString('hex'),
    password: process.env.HOST_PASSWORD || DEFAULT_PASSWORD,
    addresses,
  });
  // Results are a few dozen numbers, so a small limit is plenty.
  return attachParty(server, hub, { path: SOCKET_PATH, maxMessage: 2048 });
}
