// The screens before, between and during rounds. Player names are always set as
// plain text, never as HTML.
import type { Role } from '../forest/game';
import { KINDS, MAX_TASK, planActions } from '../forest/missions';
import type { ServerMessage, Settings } from '../net/protocol';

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

interface Row {
  name: string;
  note: string;
  /** Text, or for the host a button that switches the player. */
  role: string | HTMLButtonElement;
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
  const next = cell(typeof role === 'string' ? role : '');
  if (typeof role !== 'string') next.append(role);
  tr.append(who, next, cell(last === null ? '–' : `+${last}`, 'score'), cell(String(total), 'score total'));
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
  const result = `${names.length > 1 ? 'Tied' : 'Leader'}: ${list(names)} · ${best} points`;
  return complete ? `Everyone has hunted. ${result}` : result;
}

function describe(ending: Ending, practice: boolean): { title: string; text: string } {
  const progress = `The team finished ${ending.done} of ${ending.target} missions.`;
  // A hunter practising alone has no team or rivals to report on.
  if (practice && ending.target === 0) {
    const title = ending.reason === 'out-of-bolts' ? 'Out of bolts' : 'Time is up';
    return { title, text: '' };
  }
  if (practice && ending.reason === 'hunted-down') return { title: 'Hunter down!', text: '' };
  if (practice && ending.reason === 'survived') return { title: 'The hunter got away', text: '' };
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

/** A button on the host's screen to switch one player between the two roles. */
function switchRole(id: number, name: string, role: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = role;
  button.dataset.player = String(id);
  button.setAttribute('aria-label', `${name}: ${role}. Switch role.`);
  return button;
}

/** Fills a list of numbers, rebuilding it only when its range changes. */
function numbers(id: string, from: number, to: number, value: number): void {
  const select = $<HTMLSelectElement>(id);
  const range = `${from}-${to}`;
  if (select.dataset.range !== range) {
    select.dataset.range = range;
    select.replaceChildren(
      ...Array.from({ length: to - from + 1 }, (_, i) => new Option(String(from + i), String(from + i))),
    );
  }
  select.value = String(value);
}

function renderSettings({ hunters, plan, goal }: Settings, picked: boolean): void {
  $<HTMLSelectElement>('hunter-count').value = String(hunters);
  // A hand-picked team decides the number itself.
  $<HTMLSelectElement>('hunter-count').disabled = picked;
  $('shuffle').textContent = picked ? 'Choose at random' : 'Draw again';
  for (const kind of KINDS) numbers(`task-${kind}`, 0, MAX_TASK, plan[kind]);
  numbers('goal', 1, planActions(plan), goal);
}

function renderBoard(lobby: Lobby, you: number, choosing: boolean): void {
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
    const role = p.role === 'hunter' ? 'Hunter' : 'Deer';
    return line({
      name: p.id === you ? `${p.name} (you)` : p.name,
      note: notes.join(' · '),
      role: choosing ? switchRole(p.id, p.name, role) : role,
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

export function renderMenu(state: MenuState): void {
  const { joined, lobby, ending, practice, role, playing } = state;
  const inRound = role !== null;
  const screen = !joined || !lobby ? 'home' : inRound ? 'round' : 'lobby';
  $('menu').hidden = inRound && playing;
  for (const name of ['home', 'lobby', 'round']) $(`screen-${name}`).hidden = name !== screen;

  const finished = screen === 'lobby' && ending ? describe(ending, practice) : null;
  $('title').textContent = finished?.title ?? 'Antler and Arrow';
  $('intro').textContent = finished?.text ?? '';
  $('intro').hidden = !finished?.text;
  if (screen !== 'lobby' || !joined || !lobby) return;

  const host = lobby.players.find((p) => p.id === lobby.host);
  const hosting = joined.you === lobby.host;
  const idle = !practice && !lobby.playing;
  const choosing = idle && hosting;

  $('invite').hidden = practice;
  $('settings').hidden = !choosing;
  $('mission-settings').hidden = !choosing;
  $('board').hidden = practice;
  $('standing').hidden = practice || lobby.rounds === 0;
  $('reset-scores').hidden = !choosing || lobby.rounds === 0;
  $('room-code').textContent = joined.code;

  renderSettings(lobby.settings, lobby.picked);
  renderBoard(lobby, joined.you, choosing);

  const hunters = lobby.players.filter((p) => p.role === 'hunter').length;
  const deer = lobby.players.length - hunters;

  const start = $<HTMLButtonElement>('start');
  start.hidden = !hosting || lobby.playing;
  start.disabled = !practice && (deer === 0 || hunters === 0);
  start.textContent = !ending ? 'Start round' : practice ? 'Play again' : 'Play next round';

  // Only what stops the round from starting, or who you are waiting for.
  let waiting = '';
  if (lobby.playing) waiting = 'Round in progress';
  else if (practice) waiting = '';
  else if (!hosting) waiting = `Waiting for ${host?.name ?? 'the host'}`;
  else if (lobby.players.length < 2) waiting = 'Needs 2 players';
  else if (deer === 0) waiting = 'Needs 1 deer';
  else if (hunters === 0) waiting = 'Needs 1 hunter';
  $('waiting').textContent = waiting;
}

export function showError(message: string): void {
  $('error').textContent = message;
  $('error').hidden = !message;
}
