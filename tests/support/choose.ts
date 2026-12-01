import type { ClientMessage, ServerMessage } from '../../src/net/protocol';

interface Host {
  send: (message: ClientMessage) => void;
  last: (type: 'lobby') => Extract<ServerMessage, { type: 'lobby' }> | undefined;
}

/** Makes exactly these players the hunters, the way a host would, one at a time. */
export function chooseHunters(host: Host, wanted: number[]): void {
  const players = host.last('lobby')!.players;
  const wrong = players.filter((p) => (p.role === 'hunter') !== wanted.includes(p.id));
  // Take hunters away before adding any, to stay within the limit.
  wrong.sort((a) => (a.role === 'hunter' ? -1 : 1));
  for (const player of wrong) host.send({ type: 'pick', player: player.id });
}
