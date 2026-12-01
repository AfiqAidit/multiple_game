// The screens before, between and during rounds. Player names are always set as
// plain text, never as HTML.
import type { Role } from '../forest/game';
import { MAX_HUNTERS, type ServerMessage } from '../net/protocol';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export type Lobby = Extract<ServerMessage, { type: 'lobby' }>;
export type Ending = Extract<ServerMessage, { type: 'end' }>;
export type Joined = Extract<ServerMessage, { type: 'joined' }>;

export interface MenuState {
  joined: Joined | null;
  lobby: Lobby | null;
  ending: Ending | null;
  practice: boolean;
  /** Your role in the round being played, or null if you are not in one. */
  role: Role | null;
  /** Whether the player is looking at the forest rather than a menu. */
  playing: boolean;
}

const INTRO = {
  home: 'Hide among the herd, or hunt the players hiding in it.',
  lobby: 'Choose a role. The host starts when everyone is here.',
  turns: 'Hunters take turns. The host starts when everyone is here.',
  round: '',
};

const GOAL: Record<Role, string> = {
  deer: 'Your goal: finish the team missions before time runs out. Behave like the herd, because caught deer cannot help.',
  hunter: 'Your goal: catch every deer player. A real player gives your bolt back; any other shot uses it up.',
};

interface Row {
  name: string;
  note: string;
  role: string;
  className: string;
  last: number | null;
  total: number;
}

function cell(text: string, className = ''): HTMLTableCellElement {
  const td = document.createElement('td');
  td.className = className;
  td.textContent = text;
  return td;
}

function line({ name, note, role, className, last, total }: Row): HTMLTableRowElement {
  const tr = document.createElement('tr');
  tr.className = className;
  const who = cell(name);
  const detail = document.createElement('small');
  detail.textContent = note;
  who.append(detail);
  tr.append(who, cell(role), cell(last === null ? '–' : `+${last}`, 'score'), cell(String(total), 'score total'));
  return tr;
}

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** A sentence about who is winning the competition. */
export function leader(lobby: Lobby): string {
  if (lobby.rounds === 0) return '';
  const everyone = [...lobby.players, ...lobby.away];
  const best = Math.max(...everyone.map((p) => p.points));
  const names = everyone.filter((p) => p.points === best).map((p) => p.name);
  // Once all have hunted, the comparison is as fair as it gets.
  const complete = lobby.players.every((p) => p.hunted > 0);
  const result =
    names.length > 1 ? `${list(names)} are tied on ${best} points.` : `${names[0]} leads with ${best} points.`;
  return complete
    ? `Everyone has had a turn as hunter. ${result}`
    : `After ${lobby.rounds} round${lobby.rounds === 1 ? '' : 's'}: ${result}`;
}

function describe(ending: Ending, practice: boolean): { title: string; text: string } {
  const progress = `The team finished ${ending.done} of ${ending.target} missions.`;
  // A hunter practising alone has no team or rivals to report on.
  if (practice && ending.target === 0) {
    const title = ending.reason === 'out-of-bolts' ? 'Out of bolts' : 'Time is up';
    return { title, text: 'Practice round finished.' };
  }
  if (practice && ending.reason === 'hunted-down') {
    return { title: 'Hunter down!', text: 'That is how the chase is won.' };
  }
  if (practice && ending.reason === 'survived') {
    return { title: 'The hunter got away', text: 'Hold Shift to gallop, and steer into them.' };
  }
  if (practice) {
    return { title: ending.reason === 'complete' ? 'Missions complete!' : 'Time is up', text: progress };
  }
  switch (ending.reason) {
    case 'complete':
      return { title: 'The deer win!', text: progress };
    case 'hunted-down':
      return { title: 'The deer win!', text: `They knocked down every hunter. ${progress}` };
    case 'hunters-left':
      return { title: 'The deer win!', text: `All the hunters left. ${progress}` };
    case 'caught':
      return { title: 'The hunters win!', text: `Every deer player was caught. ${progress}` };
    case 'survived':
      return { title: 'The hunters win!', text: `They survived without bolts. ${progress}` };
    case 'time':
    case 'out-of-bolts':
      return { title: 'The hunters win!', text: `Time ran out. ${progress}` };
    case 'abandoned':
      return { title: 'Round over', text: 'All the deer players left.' };
  }
}

function renderBoard(lobby: Lobby, you: number): void {
  const scored = lobby.rounds > 0;
  // Highest first once there is something to compare.
  const players = scored ? [...lobby.players].sort((a, b) => b.points - a.points) : lobby.players;
  const best = Math.max(0, ...[...lobby.players, ...lobby.away].map((p) => p.points));
  const turns = (n: number) => `hunted ${n}×`;

  const rows = players.map((p) => {
    const notes = [];
    if (p.id === lobby.host) notes.push('host');
    if (!p.connected) notes.push('reconnecting');
    if (scored) notes.push(turns(p.hunted));
    return line({
      name: p.id === you ? `${p.name} (you)` : p.name,
      note: notes.join(' · '),
      role: p.role === 'hunter' ? 'Hunter' : 'Deer',
      className: [p.role, scored && p.points === best ? 'leading' : ''].join(' '),
      last: p.last,
      total: p.points,
    });
  });
  const gone = lobby.away.map((p) =>
    line({ name: p.name, note: turns(p.hunted), role: 'Left', className: 'gone', last: p.last, total: p.points }),
  );

  $('players').replaceChildren(...rows, ...gone);
  // Before the first round there are no scores to show.
  $('board').classList.toggle('unscored', !scored);
  $('standing').textContent = leader(lobby);
}

export function renderMenu({ joined, lobby, ending, practice, role, playing }: MenuState): void {
  const inRound = role !== null;
  const screen = !joined || !lobby ? 'home' : inRound ? 'round' : 'lobby';
  $('menu').hidden = inRound && playing;
  for (const name of ['home', 'lobby', 'round']) $(`screen-${name}`).hidden = name !== screen;

  const finished = screen === 'lobby' && ending ? describe(ending, practice) : null;
  const intro = screen === 'lobby' && lobby?.rotate ? INTRO.turns : INTRO[screen];
  $('title').textContent = finished?.title ?? 'Antler and Arrow';
  $('intro').textContent = finished?.text ?? (role ? GOAL[role] : intro);
  if (screen !== 'lobby' || !joined || !lobby) return;

  const me = lobby.players.find((p) => p.id === joined.you);
  const host = lobby.players.find((p) => p.id === lobby.host);
  const hosting = joined.you === lobby.host;
  const idle = !practice && !lobby.playing;

  $('invite').hidden = practice;
  $('settings').hidden = !idle || !hosting;
  $('roles').hidden = !idle || lobby.rotate;
  $('board').hidden = practice;
  $('standing').hidden = practice || lobby.rounds === 0;
  $('scoring').hidden = practice;
  $('reset-scores').hidden = !idle || !hosting || lobby.rounds === 0;
  $<HTMLInputElement>('rotate').checked = lobby.rotate;
  $<HTMLSelectElement>('hunter-count').value = String(lobby.hunters);
  $('hunter-count-label').hidden = !lobby.rotate;
  $('room-code').textContent = joined.code;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const addresses = local ? joined.addresses : [location.origin];
  $('share').textContent = addresses.length
    ? `Others open ${addresses.join(' or ')} and enter this code.`
    : 'Only this computer can join. To invite others, start the game with "npm run host".';

  renderBoard(lobby, joined.you);

  const hunters = lobby.players.filter((p) => p.role === 'hunter').length;
  const deer = lobby.players.length - hunters;
  $('be-deer').setAttribute('aria-pressed', String(me?.role === 'deer'));
  $('be-hunter').setAttribute('aria-pressed', String(me?.role === 'hunter'));
  $<HTMLButtonElement>('be-hunter').disabled = me?.role !== 'hunter' && hunters >= MAX_HUNTERS;

  const start = $<HTMLButtonElement>('start');
  start.hidden = !hosting || lobby.playing;
  start.disabled = !practice && (deer === 0 || hunters === 0);
  start.textContent = !ending ? 'Start round' : practice ? 'Play again' : 'Play next round';

  const missing = deer === 0 ? ' Needs at least 1 deer.' : hunters === 0 ? ' Needs at least 1 hunter.' : '';
  let waiting: string;
  if (lobby.playing) waiting = 'A round is being played. You will be in the next one.';
  else if (practice) waiting = '';
  else if (hosting && lobby.rotate && lobby.players.length < 2) waiting = 'Waiting for another player to join.';
  else if (hosting) waiting = `${deer} deer and ${hunters} of ${MAX_HUNTERS} hunters.${missing}`;
  else {
    const turn = lobby.rotate && me ? `You will be a ${me.role} next. ` : '';
    waiting = `${turn}Waiting for ${host?.name ?? 'the host'} to start.`;
  }
  $('waiting').textContent = waiting;
}

export function showError(message: string): void {
  $('error').textContent = message;
  $('error').hidden = !message;
}
