// A line to a room: over the network, or to a practice room inside this page.
import { ACTIONS } from '../forest/missions';
import { SOCKET_PATH, type ClientMessage, type ServerMessage } from '../net/protocol';
import { Room } from '../net/room';
import { TICK } from '../sim/constants';

export interface Connection {
  send(message: ClientMessage): void;
  close(): void;
}

export interface Listener {
  message(message: ServerMessage): void;
  /** The connection ended without being asked to. */
  lost(): void;
}

export function connectOnline(hello: ClientMessage, listener: Listener): Connection {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${protocol}://${location.host}${SOCKET_PATH}`);
  let closed = false;
  socket.addEventListener('open', () => socket.send(JSON.stringify(hello)));
  socket.addEventListener('message', (event) => {
    if (!closed) listener.message(JSON.parse(String(event.data)) as ServerMessage);
  });
  socket.addEventListener('close', () => {
    if (!closed) listener.lost();
  });

  return {
    send(message) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    close() {
      closed = true;
      socket.close();
    },
  };
}

/**
 * A round for one person, with computer deer and a patrolling hunter. Needs no
 * server. With `chase`, it starts at the final chase against a fleeing hunter.
 */
export function connectPractice(
  name: string,
  role: 'deer' | 'hunter',
  listener: Listener,
  chase = false,
): Connection {
  let closed = false;
  const room = new Room('PRACTICE', {
    random: Math.random,
    token: () => 'practice',
    teamPerDeer: ACTIONS,
    npcHunters: role === 'deer' ? 1 : 0,
    allowNoDeer: true,
    allowNoHunter: true,
    headStart: 0,
    chasePractice: chase,
  });
  const queue: ServerMessage[] = [];
  const id = room.join({ send: (message) => queue.push(message) }, name)!;
  room.receive(id, { type: 'role', role });
  room.receive(id, { type: 'start' });

  let last = performance.now();
  let owed = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    owed = Math.min(owed + (now - last) / 1000, 0.25);
    last = now;
    for (; owed >= TICK; owed -= TICK) room.tick();
    for (const message of queue.splice(0)) if (!closed) listener.message(message);
  }, 1000 * TICK);

  return {
    send: (message) => room.receive(id, message),
    close() {
      closed = true;
      clearInterval(loop);
    },
  };
}
