// The imposter game in the browser. Player names and clues come from other people,
// so they are only ever set as plain text, never as HTML.
import { h } from '../party/dom';
import { invitedCode, joinUrl, reachable, typedAddress } from '../party/invite';
import { qrPicture } from '../party/qr';
import './style.css';
import {
  SOCKET_PATH,
  type ClientMessage,
  type Result,
  type ServerMessage,
  type Settings,
} from './protocol';

type Lobby = Extract<ServerMessage, { type: 'lobby' }>;
type State = Extract<ServerMessage, { type: 'state' }>;

interface Session {
  code: string;
  name: string;
  token: string;
}

const SESSION_KEY = 'imposter-session';
const NAME_KEY = 'imposter-name';

const root = document.getElementById('app')!;

// ---- Connection ----------------------------------------------------------------

let socket: WebSocket | null = null;
let session: Session | null = null;
let you = 0;
let lobby: Lobby | null = null;
let state: State | null = null;
let unlocked = false;
let hostCode = '';
let pending: ClientMessage | null = null;
let notice = '';
let reconnecting = false;
let retry = 0;
/** The name typed on the home screen, kept until the room answers. */
let pendingName = '';
/** The host computer's network addresses, for inviting phones. */
let addresses: string[] = [];
/** The room code from a scanned QR code, if this page was opened that way. */
const invited = invitedCode(location.search);

const stored = (): Session | null => {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
};

function send(message: ClientMessage): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function connect(first: ClientMessage): void {
  socket?.close();
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${protocol}://${location.host}${SOCKET_PATH}`);
  socket = ws;
  ws.addEventListener('open', () => {
    reconnecting = false;
    ws.send(JSON.stringify(first));
  });
  ws.addEventListener('message', (event) => {
    if (socket === ws) receive(JSON.parse(String(event.data)) as ServerMessage);
  });
  ws.addEventListener('close', () => {
    if (socket !== ws) return;
    socket = null;
    if (session) lost();
    else if (!notice) show('The connection closed.');
  });
}

function lost(): void {
  reconnecting = true;
  draw();
  clearTimeout(retry);
  retry = window.setTimeout(() => {
    if (session) connect({ type: 'join', name: session.name, code: session.code, token: session.token });
  }, 2000);
}

function receive(message: ServerMessage): void {
  switch (message.type) {
    case 'joined':
      you = message.you;
      // An older host program does not send these.
      addresses = message.addresses ?? [];
      session = { code: message.code, name: pendingName || session?.name || '', token: message.token };
      pendingName = '';
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      notice = '';
      break;
    case 'unlocked':
      unlocked = true;
      if (pending) {
        send(pending);
        pending = null;
      }
      break;
    case 'lobby':
      lobby = message;
      if (!message.playing) state = null;
      break;
    case 'state':
      state = message;
      break;
    case 'error':
      if (message.fatal) {
        // A room that is gone, or a place taken over elsewhere, cannot be rejoined.
        forget();
        show(message.message);
        return;
      }
      toast(message.message);
      return;
  }
  draw();
}

function forget(): void {
  session = null;
  lobby = null;
  state = null;
  reconnecting = false;
  clearTimeout(retry);
  sessionStorage.removeItem(SESSION_KEY);
  socket?.close();
  socket = null;
}

function show(message: string): void {
  notice = message;
  draw();
}

let toastTimer = 0;
function toast(text: string): void {
  document.getElementById('toast')?.remove();
  document.body.append(h('div', { id: 'toast', role: 'alert' }, text));
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => document.getElementById('toast')?.remove(), 3500);
}

// ---- Inviting others -----------------------------------------------------------

/** Which of the computer's network addresses the code points to. */
let choice = 0;
/** Whether the QR code is filling the screen. */
let enlarged = false;

function invitation(): { url: string; typed: string; others: boolean } | null {
  const bases = reachable(location, addresses);
  if (bases.length === 0 || !session) return null;
  const base = bases[choice % bases.length];
  return { url: joinUrl(base, '/imposter', session.code), typed: typedAddress(base, '/imposter'), others: bases.length > 1 };
}

function enlarge(open: boolean): void {
  enlarged = open;
  draw();
}

addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && enlarged) enlarge(false);
});

/** The QR code in the host's lobby, for others to scan from this screen. */
function qrInvite(): HTMLElement | null {
  const invite = invitation();
  if (!invite) return null;
  return h(
    'div',
    { class: 'invite' },
    h('button', { class: 'qr-button', type: 'button', title: 'Show the code larger', onclick: () => enlarge(true) }, qrPicture(invite.url)),
    h('span', { class: 'hint' }, 'Scan to join. Tap the code to make it larger.'),
    invite.others
      ? h('button', { class: 'quiet', type: 'button', onclick: () => { choice++; draw(); } }, 'Not working? Try another address')
      : null,
  );
}

function largeCode(): HTMLElement | null {
  const invite = invitation();
  if (!invite) return null;
  return h(
    'div',
    { class: 'qr-overlay', onclick: () => enlarge(false) },
    h('h2', {}, 'Scan to join'),
    qrPicture(invite.url),
    h('p', {}, `Or open ${invite.typed} and type ${session!.code}`),
    h('p', { class: 'hint' }, 'Tap anywhere to close'),
  );
}

// ---- Drawing -------------------------------------------------------------------

/** What the screen is showing, ignoring the countdown, so typing is not interrupted. */
let signature = '';

function draw(): void {
  // The large code belongs to the lobby; a round starting puts it away.
  if (!lobby || state) enlarged = false;
  const view = !session ? ['home', unlocked, notice] : !lobby ? ['joining'] : state ? ['play', { ...state, left: 0 }] : ['lobby', lobby];
  const sig = JSON.stringify([view, reconnecting, you, addresses, choice, enlarged]);
  if (sig === signature) {
    updateTimer();
    return;
  }
  signature = sig;
  const content = !session ? home() : !lobby ? h('p', { class: 'banner' }, 'Joining…') : state ? playing(state) : inLobby(lobby);

  // Keep what someone was typing when the screen is redrawn around them.
  const typed = document.getElementById('entry') as HTMLInputElement | null;
  const keep = typed ? { value: typed.value, focused: document.activeElement === typed } : null;
  const large = enlarged ? largeCode() : null;
  root.replaceChildren(
    ...(reconnecting ? [h('p', { class: 'banner' }, 'Connection lost. Reconnecting…')] : []),
    content,
    ...(large ? [large] : []),
  );
  const again = document.getElementById('entry') as HTMLInputElement | null;
  if (keep && again) {
    again.value = keep.value;
    if (keep.focused) again.focus();
  } else again?.focus();
  updateTimer();
}

function updateTimer(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-timer]')) {
    const left = state?.left ?? 0;
    el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    el.classList.toggle('urgent', left <= 5);
  }
}

const timer = () => h('time', { class: 'timer', 'data-timer': '' });
const nameOf = (id: number, players: { id: number; name: string }[]) => players.find((p) => p.id === id)?.name ?? '?';

// ---- Home ----------------------------------------------------------------------

function home(): HTMLElement {
  const name = h('input', {
    id: 'name',
    maxLength: 16,
    placeholder: 'Your name',
    autocomplete: 'nickname',
    value: localStorage.getItem(NAME_KEY) ?? '',
  });
  const code = h('input', {
    id: 'code',
    maxLength: 4,
    placeholder: 'Room code',
    autocomplete: 'off',
    spellcheck: false,
    autocapitalize: 'characters',
    value: invited ?? '',
  });
  const who = () => {
    const value = name.value.trim() || 'Player';
    localStorage.setItem(NAME_KEY, name.value.trim());
    return value;
  };
  const begin = (first: ClientMessage, as: string) => {
    notice = '';
    session = null;
    // The session is saved once the room answers, with the token it gives.
    pendingName = as;
    connect(first);
  };
  const join = (event: Event) => {
    event.preventDefault();
    const value = code.value.trim().toUpperCase();
    if (!value) return toast('Type the room code first.');
    hostCode = value;
    begin({ type: 'join', name: who(), code: value }, who());
  };
  // After scanning, only the name is missing, so the keyboard's "go" there joins too.
  name.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && code.value.trim()) join(event);
  });

  return h(
    'section',
    { class: 'card home' },
    h('h1', {}, 'Imposter'),
    h('p', { class: 'tagline' }, 'Everyone knows the secret word. Except one of you.'),
    notice ? h('p', { class: 'error', role: 'alert' }, notice) : null,
    invited && !notice ? h('p', { class: 'hint' }, 'You scanned in! Add your name and tap Join.') : null,
    name,
    h('form', { class: 'row', onsubmit: join }, code, h('button', { type: 'submit' }, 'Join')),
    unlocked
      ? h(
          'button',
          { type: 'button', onclick: () => {
            session = null;
            pendingName = who();
            send({ type: 'create', name: who(), password: hostCode });
          } },
          'Create a room',
        )
      : null,
    h('a', { class: 'back', href: '/' }, '← Antler and Arrow'),
  );
}

// ---- Lobby ---------------------------------------------------------------------

function inLobby(l: Lobby): HTMLElement {
  const host = l.host === you;
  const invite = invitation();
  const category = h(
    'select',
    { id: 'category', onchange: () => update() },
    h('option', { value: '' }, 'Random each round'),
    ...l.categories.map((c) => h('option', { value: c, selected: c === l.settings.category }, c)),
  );
  const imposters = h(
    'select',
    { id: 'imposters', onchange: () => update() },
    h('option', { value: 0, selected: l.settings.imposters === 0 }, 'Automatic'),
    ...[1, 2, 3].map((n) => h('option', { value: n, selected: l.settings.imposters === n }, String(n))),
  );
  function update(): void {
    const settings: Settings = { imposters: Number(imposters.value), category: category.value };
    send({ type: 'settings', settings });
  }

  const rows = l.players.map((p) =>
    h(
      'tr',
      { class: p.connected ? '' : 'away' },
      h('td', {}, p.name, p.id === l.host ? h('small', {}, ' (host)') : null, p.id === you ? h('small', {}, ' (you)') : null),
      h('td', { class: 'score' }, p.last === null ? '–' : `+${p.last}`),
      h('td', { class: 'score total' }, String(p.points)),
    ),
  );
  const enough = l.players.length >= l.minPlayers;

  let armed = false;
  const reset = h('button', { class: 'quiet', type: 'button' }, 'Reset scores');
  reset.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      reset.textContent = 'Really reset?';
      setTimeout(() => {
        armed = false;
        reset.textContent = 'Reset scores';
      }, 3000);
    } else send({ type: 'reset-scores' });
  });

  return h(
    'section',
    { class: 'card lobby' },
    h('div', { class: 'code' }, 'Room code ', h('strong', {}, session?.code ?? '')),
    h(
      'p',
      { class: 'hint' },
      invite
        ? `Others open ${invite.typed} and type this code.`
        : 'Phones cannot reach “localhost”. Start the game with npm run host to invite them.',
    ),
    host ? qrInvite() : null,
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Player'), h('th', { class: 'score' }, 'Last'), h('th', { class: 'score' }, 'Total'))),
      h('tbody', {}, ...rows),
    ),
    l.rounds > 0 ? h('p', { class: 'hint' }, `${l.rounds} round${l.rounds === 1 ? '' : 's'} played.`) : null,
    host
      ? h(
          'div',
          { class: 'settings' },
          h('label', {}, 'Imposters', imposters),
          h('label', {}, 'Category', category),
          h(
            'button',
            { type: 'button', disabled: !enough, onclick: () => send({ type: 'start' }) },
            enough ? 'Start round' : `Need ${l.minPlayers} players`,
          ),
          reset,
        )
      : h('p', { class: 'hint' }, 'Waiting for the host to start the round.'),
    h('button', { class: 'quiet', type: 'button', onclick: () => { send({ type: 'leave' }); forget(); draw(); } }, 'Leave room'),
  );
}

// ---- Round ---------------------------------------------------------------------

const TITLES = {
  clues: 'Clues',
  discuss: 'Discuss',
  vote: 'Vote',
  guess: 'One last guess',
  reveal: 'Results',
} as const;

function playing(s: State): HTMLElement {
  const host = lobby?.host === you;
  const secret =
    s.role === 'crew'
      ? h('div', { class: 'secret crew' }, h('small', {}, `Category: ${s.category}`), h('strong', {}, s.word ?? ''))
      : s.role === 'imposter'
        ? h(
            'div',
            { class: 'secret imposter' },
            h('small', {}, `Category: ${s.category}`),
            h('strong', {}, 'You are the imposter'),
            h('span', {}, s.partners.length ? `With ${s.partners.map((id) => nameOf(id, s.players)).join(' and ')}. ` : '', 'Blend in and work out the word.'),
          )
        : h('div', { class: 'secret' }, h('small', {}, `Category: ${s.category}`), h('strong', {}, 'Watching this round'));

  const body =
    s.phase === 'clues' ? clues(s, host)
    : s.phase === 'discuss' ? discuss(s, host)
    : s.phase === 'vote' ? vote(s, host)
    : s.phase === 'guess' ? guess(s)
    : results(s, host);

  return h(
    'section',
    { class: 'card round' },
    h('header', {}, h('h2', {}, TITLES[s.phase]), s.phase === 'reveal' ? null : timer()),
    s.phase === 'reveal' ? null : secret,
    body,
  );
}

function clueList(s: State): HTMLElement {
  return h(
    'ol',
    { class: 'clues' },
    ...s.players.map((p) => {
      const given = s.clues.find((c) => c.id === p.id);
      const current = s.turn === p.id;
      return h(
        'li',
        { class: `${current ? 'turn' : ''} ${p.here ? '' : 'away'}`.trim() },
        h('span', { class: 'who' }, p.name),
        h('span', { class: 'word' }, given ? (given.word ?? 'skipped') : current ? '…' : ''),
      );
    }),
  );
}

function clues(s: State, host: boolean): HTMLElement {
  const mine = s.turn === you;
  const input = h('input', { id: 'entry', maxLength: 24, placeholder: 'One-word clue', autocomplete: 'off', spellcheck: false });
  const submit = (event: Event) => {
    event.preventDefault();
    send({ type: 'clue', word: input.value });
    input.value = '';
  };
  return h(
    'div',
    {},
    h('p', { class: 'lead' }, mine ? 'Your turn. Give a one-word clue that fits the word, without making it too easy.' : s.turn === null ? '' : `${nameOf(s.turn, s.players)} is thinking of a clue…`),
    mine ? h('form', { class: 'row', onsubmit: submit }, input, h('button', { type: 'submit' }, 'Send')) : null,
    clueList(s),
    host ? h('button', { class: 'quiet', type: 'button', onclick: () => send({ type: 'next' }) }, 'Skip this turn') : null,
  );
}

function discuss(s: State, host: boolean): HTMLElement {
  return h(
    'div',
    {},
    h('p', { class: 'lead' }, 'Talk it through out loud. Who gave a clue that did not quite fit?'),
    clueList(s),
    host ? h('button', { type: 'button', onclick: () => send({ type: 'next' }) }, 'Start voting now') : null,
  );
}

function vote(s: State, host: boolean): HTMLElement {
  const playing = s.role !== 'watching';
  const buttons = s.players
    .filter((p) => p.id !== you)
    .map((p) =>
      h(
        'button',
        {
          type: 'button',
          class: `pick ${s.myVote === p.id ? 'chosen' : ''}`.trim(),
          disabled: !playing,
          onclick: () => send({ type: 'vote', player: p.id }),
        },
        p.name,
        s.voted.includes(p.id) ? h('small', {}, 'voted') : null,
      ),
    );
  return h(
    'div',
    {},
    h('p', { class: 'lead' }, playing ? 'Who is the imposter? You can change your mind until time runs out.' : 'The group is voting.'),
    h('div', { class: 'picks' }, ...buttons),
    h('p', { class: 'hint' }, `${s.voted.length} of ${s.players.filter((p) => p.here).length} have voted. A tie means nobody is picked.`),
    host ? h('button', { class: 'quiet', type: 'button', onclick: () => send({ type: 'next' }) }, 'Count votes now') : null,
  );
}

function guess(s: State): HTMLElement {
  const me = s.accused === you;
  const input = h('input', { id: 'entry', maxLength: 24, placeholder: 'The secret word', autocomplete: 'off', spellcheck: false });
  const submit = (event: Event) => {
    event.preventDefault();
    send({ type: 'guess', word: input.value });
  };
  return h(
    'div',
    {},
    h(
      'p',
      { class: 'lead' },
      me
        ? 'You were caught! Name the secret word and you still win.'
        : `${s.accused === null ? 'Someone' : nameOf(s.accused, s.players)} was picked, and is the imposter. One chance to name the word…`,
    ),
    me ? h('form', { class: 'row', onsubmit: submit }, input, h('button', { type: 'submit' }, 'Guess')) : null,
  );
}

function headline(r: Result, s: State): { title: string; text: string } {
  const who = (id: number) => nameOf(id, s.players);
  const imposters = r.imposters.map(who).join(' and ');
  const accused = s.accused === null ? '' : who(s.accused);
  switch (r.outcome) {
    case 'caught':
      return { title: 'The crew wins!', text: `${accused} was caught${r.guess ? ` and guessed “${r.guess}”, which is wrong` : ''}.` };
    case 'guessed':
      return { title: 'The imposters win!', text: `${accused} was caught, but guessed “${r.guess}”. That is the word.` };
    case 'escaped':
      return { title: 'The imposters win!', text: 'The votes were split, so nobody was picked.' };
    case 'framed':
      return { title: 'The imposters win!', text: `The group picked ${accused}, who was on the crew.` };
    case 'abandoned':
      return { title: 'Round cancelled', text: `Too many players left. It was ${imposters}.` };
  }
}

function results(s: State, host: boolean): HTMLElement {
  const r = s.result!;
  const { title, text } = headline(r, s);
  const who = (id: number) => nameOf(id, s.players);
  const earned = [...r.points].sort((a, b) => b.points - a.points);
  return h(
    'div',
    { class: 'results' },
    h('h3', {}, title),
    h('p', { class: 'lead' }, text),
    h('p', {}, 'The word was ', h('strong', {}, r.word), `. The imposter${r.imposters.length > 1 ? 's were ' : ' was '}`, h('strong', {}, r.imposters.map(who).join(' and ')), '.'),
    r.votes.length
      ? h(
          'details',
          {},
          h('summary', {}, 'Who voted for whom'),
          h('ul', { class: 'votes' }, ...r.votes.map((v) => h('li', {}, `${who(v.voter)} → ${who(v.target)}`))),
        )
      : null,
    h('ul', { class: 'points' }, ...earned.map((p) => h('li', {}, h('span', {}, who(p.id)), h('b', {}, `+${p.points}`)))),
    host
      ? h('button', { type: 'button', onclick: () => send({ type: 'next' }) }, 'Back to the lobby')
      : h('p', { class: 'hint' }, 'Waiting for the host…'),
  );
}

// ---- Start ---------------------------------------------------------------------

// Take a place back after a refresh. A newly scanned code for another room wins
// over the old place.
const saved = stored();
if (saved && invited && saved.code !== invited) sessionStorage.removeItem(SESSION_KEY);
else if (saved) {
  session = saved;
  connect({ type: 'join', name: saved.name, code: saved.code, token: saved.token });
}
draw();
