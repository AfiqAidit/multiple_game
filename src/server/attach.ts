// Connects the game rooms to a web server over WebSockets.
import { randomBytes } from 'node:crypto';
import type { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { Hub } from '../net/hub';
import { SOCKET_PATH } from '../net/protocol';
import { TICK } from '../sim/constants';

/** Skip updates for a connection that has this many bytes still waiting. */
const BACKLOG_LIMIT = 256 * 1024;
const MAX_MESSAGE = 2048;
const MAX_CONNECTIONS = 100;
/**
 * Needed to open a room. Set HOST_PASSWORD on the host to use a private one,
 * because this default can be read by anyone who has the code.
 */
export const DEFAULT_PASSWORD = 'afiq';

/** This computer's addresses on the local network, for others to open. */
export function lanAddresses(port: number): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((net) => net !== undefined && net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.'))
    .map((net) => `http://${net!.address}:${port}`);
}

/** Starts the game on a web server. Returns a function that stops it. */
export function attachGame(server: Pick<EventEmitter, 'on' | 'off'>, addresses: string[] = []): () => void {
  const hub = new Hub({
    random: () => randomBytes(4).readUInt32BE() / 2 ** 32,
    token: () => randomBytes(16).toString('hex'),
    addresses,
    password: process.env.HOST_PASSWORD || DEFAULT_PASSWORD,
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
  const alive = new WeakSet<WebSocket>();

  const upgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    // Other connections, such as the development server's, are left alone.
    if (request.url?.split('?')[0] !== SOCKET_PATH) return;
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
        if (message.type === 'state' && ws.bufferedAmount > BACKLOG_LIMIT) return;
        ws.send(JSON.stringify(message));
        if (message.type === 'error' && message.fatal) ws.close();
      },
    });
    ws.on('pong', () => alive.add(ws));
    ws.on('message', (raw) => {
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

  // A fixed-step loop that catches up if the timer runs late.
  let last = performance.now();
  let owed = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    owed = Math.min(owed + (now - last) / 1000, 0.25);
    last = now;
    for (; owed >= TICK; owed -= TICK) hub.tick();
  }, 1000 * TICK);

  // Drop connections that stopped answering, such as a laptop that went to sleep.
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
