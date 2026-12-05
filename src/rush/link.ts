// A browser's line to a rush room: joining, taking a place back after a refresh or a
// dropped connection, and keeping the latest room state. The phone and the big screen
// both use it.
import { SOCKET_PATH, type ClientMessage, type Kind, type ServerMessage } from './protocol';

export type State = Extract<ServerMessage, { type: 'state' }>;

interface Session {
  code: string;
  name: string;
  token: string;
}

export class Link {
  state: State | null = null;
  you = 0;
  code = '';
  /** The host computer's network addresses. Only screens are told. */
  addresses: string[] = [];
  /** The host code was accepted. Only used by the phone page, to say it is the wrong page. */
  unlocked = false;
  /** Why the last attempt to join failed, to show on the first screen. */
  notice = '';
  /** The connection dropped and is being tried again. */
  lost = false;
  private socket: WebSocket | null = null;
  private session: Session | null;
  private retry = 0;
  private pendingName = '';

  constructor(
    private readonly kind: Kind,
    private readonly key: string,
    private readonly changed: () => void,
    private readonly complain: (message: string) => void,
    /** A player cheered. Only screens hear this. */
    private readonly cheered: (player: number) => void = () => {},
  ) {
    this.session = this.stored();
  }

  /** In a room, or on the way back into one. */
  get inRoom(): boolean {
    return this.session !== null;
  }

  /**
   * Takes a place back after a refresh. An invitation to another room, such as a
   * newly scanned code, wins over the old place.
   */
  resume(invited: string | null = null): void {
    if (this.session && invited && this.session.code !== invited) this.reset();
    if (this.session) {
      this.code = this.session.code;
      this.connect({ type: 'join', name: this.session.name, code: this.session.code, token: this.session.token, kind: this.kind });
    }
  }

  join(name: string, code: string): void {
    this.reset();
    this.pendingName = name;
    this.connect({ type: 'join', name, code, kind: this.kind });
  }

  /** Opens a new room. Only a screen may. */
  create(password: string): void {
    this.reset();
    this.pendingName = 'Screen';
    this.connect({ type: 'create', name: 'Screen', password, kind: 'screen' });
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  leave(): void {
    this.send({ type: 'leave' });
    this.reset();
    this.changed();
  }

  private stored(): Session | null {
    try {
      return JSON.parse(sessionStorage.getItem(this.key) ?? 'null') as Session | null;
    } catch {
      return null;
    }
  }

  private reset(): void {
    clearTimeout(this.retry);
    this.socket?.close();
    this.socket = null;
    this.session = null;
    this.state = null;
    this.lost = false;
    this.unlocked = false;
    this.notice = '';
    sessionStorage.removeItem(this.key);
  }

  private connect(first: ClientMessage): void {
    this.socket?.close();
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${protocol}://${location.host}${SOCKET_PATH}`);
    this.socket = ws;
    ws.addEventListener('open', () => {
      this.lost = false;
      ws.send(JSON.stringify(first));
    });
    ws.addEventListener('message', (event) => {
      if (this.socket === ws) this.receive(JSON.parse(String(event.data)) as ServerMessage);
    });
    ws.addEventListener('close', () => {
      if (this.socket !== ws) return;
      this.socket = null;
      if (this.session) this.drop();
      else if (!this.notice) {
        this.notice = 'The connection closed.';
        this.changed();
      }
    });
  }

  /** The connection was lost without being asked: try again soon, with the same place. */
  private drop(): void {
    this.lost = true;
    this.changed();
    clearTimeout(this.retry);
    this.retry = window.setTimeout(() => {
      const s = this.session;
      if (s) this.connect({ type: 'join', name: s.name, code: s.code, token: s.token, kind: this.kind });
    }, 2000);
  }

  private receive(message: ServerMessage): void {
    switch (message.type) {
      case 'joined':
        this.you = message.you;
        this.code = message.code;
        // An older host program does not send these.
        this.addresses = message.addresses ?? [];
        this.session = { code: message.code, name: this.pendingName || this.session?.name || '', token: message.token };
        this.pendingName = '';
        sessionStorage.setItem(this.key, JSON.stringify(this.session));
        break;
      case 'unlocked':
        this.unlocked = true;
        break;
      case 'cheer':
        this.cheered(message.player);
        return;
      case 'state':
        this.state = message;
        break;
      case 'error':
        if (message.fatal) {
          // A room that is gone, or a place taken over elsewhere, cannot be rejoined.
          this.reset();
          this.notice = message.message;
          break;
        }
        this.complain(message.message);
        return;
    }
    this.changed();
  }
}
