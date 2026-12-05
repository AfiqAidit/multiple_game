// Real connections over the network stack, with a full group of players.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { SOCKET_PATH, type ClientMessage, type ServerMessage } from '../src/net/protocol';
import { Timeline } from '../src/net/timeline';
import { attachGame, DEFAULT_PASSWORD } from '../src/server/attach';
import { webServer } from '../src/server/web';

let server: Server;
let stop: () => void;
let port: number;
let folder: string;
const sockets: WebSocket[] = [];

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'antler-'));
  mkdirSync(join(folder, 'site'));
  writeFileSync(join(folder, 'site/index.html'), '<h1>game</h1>');
  writeFileSync(join(folder, 'secret.txt'), 'secret');
  server = webServer(join(folder, 'site'));
  stop = attachGame(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  for (const socket of sockets) socket.terminate();
  stop();
  await new Promise((done) => server.close(done));
  rmSync(folder, { recursive: true, force: true });
});

async function player(origin?: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${SOCKET_PATH}`, { origin });
  sockets.push(socket);
  const inbox: ServerMessage[] = [];
  socket.on('message', (data) => inbox.push(JSON.parse(data.toString()) as ServerMessage));
  await new Promise((done, fail) => socket.once('open', done).once('error', fail));

  const next = async <T extends ServerMessage['type']>(type: T) => {
    for (let i = 0; i < 300; i++) {
      const found = inbox.findLast((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
      if (found) return found;
      await new Promise((done) => setTimeout(done, 10));
    }
    throw new Error(`No ${type} message arrived`);
  };
  return { socket, inbox, next, send: (m: ClientMessage) => socket.send(JSON.stringify(m)) };
}

describe('the web server', () => {
  const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`);

  it('serves the game page', async () => {
    const response = await get('/');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toContain('game');
  });

  it('does not serve files outside the game folder', async () => {
    for (const path of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt']) {
      const response = await get(path);
      expect(response.status, path).toBeGreaterThanOrEqual(400);
      expect(await response.text()).not.toContain('secret');
    }
  });

  it('survives a broken address', async () => {
    expect((await get('/%E0%A4%A')).status).toBe(400);
    expect((await get('/missing.js')).status).toBe(404);
  });
});

describe('online play', () => {
  it('runs a round for 15 players', async () => {
    const players = await Promise.all(Array.from({ length: 15 }, () => player()));
    players[0].send({ type: 'create', name: 'Host', password: DEFAULT_PASSWORD });
    const { code } = await players[0].next('joined');
    for (const [i, p] of players.slice(1).entries()) p.send({ type: 'join', code, name: `Guest ${i + 1}` });
    await Promise.all(players.map((p) => p.next('joined')));
    // A hosted game takes turns, and picks 3 hunters for a group this size.
    await expect
      .poll(async () => (await players[0].next('lobby')).players.filter((p) => p.role === 'hunter').length)
      .toBe(3);
    players[0].send({ type: 'start' });
    const starts = await Promise.all(players.map((p) => p.next('start')));
    expect(new Set(starts.map((s) => s.you)).size).toBe(15);

    const before = players.map((p) => p.inbox.filter((m) => m.type === 'state').length);
    const walking = setInterval(() => {
      for (const p of players) p.send({ type: 'input', x: 1, z: 0, run: false });
    }, 40);
    await new Promise((done) => setTimeout(done, 2000));
    clearInterval(walking);

    const timeline = new Timeline();
    for (const [i, p] of players.entries()) {
      const states = p.inbox.filter((m) => m.type === 'state');
      // About 20 a second, with room for a busy computer.
      expect(states.length - before[i]).toBeGreaterThan(28);
    }
    const state = await players[0].next('state');
    timeline.push(state.time, state.actors);
    // 30 computer deer, 12 player deer and 3 hunters.
    expect(timeline.advance(0.016)).toHaveLength(45);
    // One mushroom for each of the 12 deer players.
    expect(state.mushrooms).toHaveLength(12);
  });

  it('only opens a room for someone with the host password', async () => {
    const stranger = await player();
    stranger.send({ type: 'create', name: 'Stranger' });
    await expect(stranger.next('error')).resolves.toMatchObject({ message: 'Wrong password.' });
    expect(stranger.inbox.some((m) => m.type === 'joined')).toBe(false);
  });

  it('shows the host tools for the host code', async () => {
    const host = await player();
    host.send({ type: 'join', code: DEFAULT_PASSWORD.toUpperCase(), name: 'Host' });
    await expect(host.next('unlocked')).resolves.toEqual({ type: 'unlocked' });
  });

  it('turns away pages from other websites', async () => {
    await expect(player('http://elsewhere.example')).rejects.toThrow();
  });

  it('drops oversized messages without stopping the server', async () => {
    const rude = await player();
    const closed = new Promise((done) => rude.socket.once('close', done));
    rude.socket.send('x'.repeat(10_000));
    await closed;
    const polite = await player();
    polite.send({ type: 'create', name: 'Still working', password: DEFAULT_PASSWORD });
    await expect(polite.next('joined')).resolves.toBeDefined();
  });
});
