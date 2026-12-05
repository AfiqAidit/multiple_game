// Connects a party game's hub to a web server over a WebSocket path of its own, so
// several games can share one server without disturbing each other.
import type { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Connection, PartyServer } from './hub';

const MAX_CONNECTIONS = 100;
/** Seconds between room updates. */
const STEP = 0.25;
/** A connection may send a burst of this many messages, then this many a second. */
const BURST = 40;
const REFILL = 20;

export interface Party<S> {
  connect(client: { send(message: S): void }): Connection;
  tick(seconds: number): void;
}

export interface PartyOptions {
  /** The WebSocket path, such as `/imposter-ws`. */
  path: string;
  /** The largest message accepted from a browser, in bytes. */
  maxMessage: number;
}

/** Starts a game on a web server. Returns a function that stops it. */
export function attachParty<S extends { type: string }>(
  server: Pick<EventEmitter, 'on' | 'off'>,
  hub: Party<S>,
  { path, maxMessage }: PartyOptions,
): () => void {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: maxMessage });
  const alive = new WeakSet<WebSocket>();

  const upgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    // Other connections, such as another game's, are left alone.
    if (request.url?.split('?')[0] !== path) return;
    // Only pages served by this server may connect.
    const origin = request.headers.origin;
    if (origin && URL.parse(origin)?.host !== request.headers.host) return void socket.destroy();
    if (sockets.clients.size >= MAX_CONNECTIONS) return void socket.destroy();
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws));
  };
  server.on('upgrade', upgrade);

  sockets.on('connection', (ws: WebSocket) => {
    alive.add(ws);
    const connection = hub.connect({
      send: (message) => {
        if (ws.readyState !== ws.OPEN) return;
        ws.send(JSON.stringify(message));
        const { type, fatal } = message as unknown as PartyServer & { fatal?: boolean };
        if (type === 'error' && fatal) ws.close();
      },
    });
    let allowance = BURST;
    let refilled = performance.now();
    ws.on('pong', () => alive.add(ws));
    ws.on('message', (raw) => {
      const now = performance.now();
      allowance = Math.min(BURST, allowance + ((now - refilled) / 1000) * REFILL);
      refilled = now;
      // Someone sending far more than a person could is ignored, not obeyed.
      if (allowance < 1) return;
      allowance--;
      let data: unknown;
      try {
        data = JSON.parse(raw.toString());
      } catch {
        return;
      }
      connection.message(data);
    });
    ws.on('close', () => connection.closed());
    ws.on('error', () => ws.terminate());
  });

  let last = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    // After a long stall, do not rush through a whole phase at once.
    hub.tick(Math.min((now - last) / 1000, 1));
    last = now;
  }, STEP * 1000);

  // Drop connections that stopped answering, such as a phone that went to sleep.
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, 5000);

  return () => {
    clearInterval(loop);
    clearInterval(heartbeat);
    server.off('upgrade', upgrade);
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
  };
}
