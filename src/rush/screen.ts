// Team Rush on the big screen: the host's laptop on the TV. It opens the room, shows
// the code and the teams, runs the race and celebrates the winners, and has the
// host's controls. Names come from other people, so they are only ever plain text.
import { h, toast } from '../party/dom';
import { joinUrl, reachable, typedAddress } from '../party/invite';
import { qrPicture } from '../party/qr';
import './style.css';
import { demo } from './demo';
import { confetti, countUp, replay, splash } from './fx';
import { GAME_IDS, GAMES, SPECIAL_ID, type GameId } from './games';
import { Link, type State } from './link';
import { petUrl } from './pets';
import { podium } from './podium';
import { parseSettings, ROUND_CHOICES, type Settings } from './protocol';
import { soundOn, sounds, toggleSound, unlockSound } from './sound';
import { capOf, leaders, points, TEAM_CHOICES, TEAMS } from './teams';

const root = document.getElementById('app')!;
const link = new Link('screen', 'rush-screen', () => draw(), toast, cheer);

type Player = State['players'][number];

const isHost = (s: State) => s.host === link.you;
const pet = (index: number, alt = '') => h('img', { src: petUrl(index), alt });
const colours = (team: number) => `--side:${TEAMS[team].colour}; --side-deep:${TEAMS[team].deep}`;

for (const gesture of ['pointerdown', 'keydown']) addEventListener(gesture, unlockSound);

/** A player waved: their pet hops. */
function cheer(id: number): void {
  const el = document.querySelector(`[data-player="${id}"]`);
  if (el) replay(el, 'hop');
  sounds.cheer();
}

// ---- Inviting phones ----------------------------------------------------------------

/** Which of the computer's network addresses the code points to. */
let choice = 0;
/** The phase in which the code was opened large, or null while it is small. */
let enlarged: State['phase'] | null = null;

function invitation(): { url: string; typed: string; others: boolean } | null {
  const bases = reachable(location, link.addresses);
  if (bases.length === 0) return null;
  const base = bases[choice % bases.length];
  return { url: joinUrl(base, '/rush', link.code), typed: typedAddress(base, '/rush'), others: bases.length > 1 };
}

function enlarge(phase: State['phase'] | null): void {
  enlarged = phase;
  draw();
}

addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && enlarged) enlarge(null);
});

/** The middle of the lobby: scan to join. */
function scan(s: State): HTMLElement {
  const invite = invitation();
  if (!invite) {
    return h(
      'div',
      { class: 'scan' },
      h('p', { class: 'no-code' }, 'No address that phones can reach. Connect to Wi-Fi and start the game with npm run host to get a QR code here.'),
    );
  }
  return h(
    'div',
    { class: 'scan' },
    h('button', { class: 'qr-button', type: 'button', title: 'Show the code larger', onclick: () => enlarge(s.phase) }, qrPicture(invite.url)),
    h('b', {}, 'Scan to join'),
    invite.others
      ? h('button', { class: 'other-address', type: 'button', onclick: () => { choice++; draw(); } }, 'Not working? Try another address')
      : null,
  );
}

/** The code filling the screen, for the back of the room. */
function largeCode(): HTMLElement | null {
  const invite = invitation();
  if (!invite) return null;
  return h(
    'div',
    { class: 'qr-overlay', onclick: () => enlarge(null) },
    h('h2', { class: 'shout' }, 'Scan to join'),
    qrPicture(invite.url),
    h('p', { class: 'how' }, `Or open ${invite.typed} and type ${link.code}`),
    h('p', {}, 'Click anywhere to close'),
  );
}

// ---- Choosing the games -------------------------------------------------------------

const ICONS: Record<GameId, string> = { tap: '👆', memory: '🧠', maths: '➗', odd: '🔍', bar: '🎯', pop: '💣', swipe: '↔️', balloon: '🎈', trick: '⚡' };
/** The host's choices are remembered, since restarting the program forgets rooms. */
const SETTINGS_KEY = 'rush-settings';
/** Whether the list of games is open. */
let choosing = false;
/** The room the remembered choices have been put back into. */
let restoredFor = '';

function change(s: State, settings: Partial<Settings>): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...s.settings, ...settings }));
  link.send({ type: 'settings', settings });
}

function restore(s: State): void {
  if (s.phase !== 'lobby' || !isHost(s) || restoredFor === link.code) return;
  restoredFor = link.code;
  try {
    const saved = parseSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null'));
    if (saved && JSON.stringify({ ...s.settings, ...saved }) !== JSON.stringify(s.settings)) {
      link.send({ type: 'settings', settings: saved });
    }
  } catch {
    // Nothing worth remembering.
  }
}

function choose(open: boolean): void {
  choosing = open;
  draw();
}

addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && choosing) choose(false);
});

/** Every game as a tile to put in or leave out, each with a button to try it. */
function chooser(s: State): HTMLElement {
  const chosen = s.settings.games;
  const tiles = GAME_IDS.map((id) => {
    const game = GAMES[id];
    const on = chosen.includes(id);
    const toggle = () => change(s, { games: on ? chosen.filter((other) => other !== id) : GAME_IDS.filter((g) => g === id || chosen.includes(g)) });
    return h(
      'div',
      { class: 'game-tile' },
      h(
        'button',
        {
          class: 'game-toggle',
          type: 'button',
          'aria-pressed': String(on),
          // A match needs at least one game.
          disabled: on && chosen.length === 1,
          onclick: toggle,
        },
        h('span', { class: 'game-icon' }, ICONS[id]),
        h('strong', {}, game.title),
        h('small', {}, game.how),
        h('em', {}, on ? '✓ In the match' : 'Left out'),
      ),
      h(
        'button',
        {
          class: 'try',
          type: 'button',
          disabled: s.players.length === 0,
          onclick: () => {
            choosing = false;
            link.send({ type: 'test', game: id });
          },
        },
        'Try it now',
      ),
    );
  });
  // The special round is switched on or off as a whole, and is never one of the rounds.
  const surprise = s.settings.surprise;
  tiles.push(
    h(
      'div',
      { class: 'game-tile special' },
      h(
        'button',
        { class: 'game-toggle', type: 'button', 'aria-pressed': String(surprise), onclick: () => change(s, { surprise: !surprise }) },
        h('span', { class: 'game-icon' }, ICONS[SPECIAL_ID]),
        h('strong', {}, 'Surprise round'),
        h('small', {}, 'Once per match, near the end. Double points. Trick Button has no how-to, so it stays a surprise.'),
        h('em', {}, surprise ? '✓ In the match' : 'Left out'),
      ),
      h(
        'button',
        {
          class: 'try',
          type: 'button',
          disabled: s.players.length === 0,
          onclick: () => {
            choosing = false;
            link.send({ type: 'test', game: SPECIAL_ID });
          },
        },
        'Try it now',
      ),
    ),
  );
  const rounds = s.settings.rounds;
  const note =
    rounds > chosen.length
      ? `${rounds} rounds from ${chosen.length} game${chosen.length === 1 ? '' : 's'}: some are played more than once.`
      : `Each match plays ${rounds} of these ${chosen.length} games.`;
  const extra = surprise ? ' The surprise round is extra.' : '';
  return h(
    'div',
    { class: 'chooser' },
    h(
      'header',
      {},
      h('h2', { class: 'shout' }, 'Choose the games'),
      h(
        'div',
        { class: 'chooser-buttons' },
        h('button', { class: 'quiet', type: 'button', disabled: chosen.length === GAME_IDS.length, onclick: () => change(s, { games: [...GAME_IDS] }) }, 'Select all'),
        h('button', { type: 'button', onclick: () => choose(false) }, 'Done'),
      ),
    ),
    h('div', { class: 'game-grid' }, ...tiles),
    h('p', {}, s.players.length === 0 ? `${note}${extra} Join with a phone to try one.` : `${note}${extra} Trying one needs only one player.`),
  );
}

// ---- Drawing ------------------------------------------------------------------------

let signature = '';
/** Players already shown, so only newcomers pop in. */
const seen = new Set<number>();
let greeted = false;
/** Moments already celebrated, so a redraw does not repeat them. */
const done = new Set<string>();
let called = '';
let before = '';

function once(key: string, then: () => void): boolean {
  if (done.has(key)) return false;
  done.add(key);
  then();
  return true;
}

function draw(): void {
  const s = link.state;
  // A new part of the match puts the large code away.
  if (!s || (enlarged && s.phase !== enlarged)) enlarged = null;
  if (!s || s.phase !== 'lobby') choosing = false;
  if (s) restore(s);
  const view = !link.inRoom
    ? ['home', link.notice]
    : !s
      ? ['joining']
      : s.phase === 'play'
        ? ['play', s.round, s.seed, s.host, s.teams.length, s.players.map((p) => [p.id, p.name, p.pet, p.team, p.here, p.playing])]
        : [s.phase, { ...s, left: 0 }];
  const sig = JSON.stringify([view, link.lost, link.you, link.addresses, choice, enlarged, choosing]);
  if (sig !== signature) {
    signature = sig;
    const body = !link.inRoom ? home() : !s ? h('p', { class: 'banner' }, 'Opening the room…') : room(s);
    const large = enlarged ? largeCode() : null;
    // The list keeps its place when the screen is redrawn around it.
    const scrolled = root.querySelector('.chooser')?.scrollTop ?? 0;
    const list = choosing && s ? chooser(s) : null;
    root.replaceChildren(
      ...(link.lost ? [h('p', { class: 'banner' }, 'Connection lost. Reconnecting…')] : []),
      body,
      ...(large ? [large] : []),
      ...(list ? [list] : []),
    );
    if (list) list.scrollTop = scrolled;
  }
  if (s) {
    countIn(s);
    refresh(s);
  }
}

/** 3, 2, 1, Go! before each game, and ticks for its last seconds. */
function countIn(s: State): void {
  // The special round starts quietly: its rules are the first thing to read.
  if (s.game === SPECIAL_ID) return void (before = s.phase);
  let call = '';
  if (s.phase === 'intro' && s.left > 0 && s.left <= 3) call = String(s.left);
  else if (s.phase === 'play' && before === 'intro') call = 'Go!';
  else if (s.phase === 'play' && s.left > 0 && s.left <= 3) call = `end${s.left}`;
  if (call && called !== `${s.round}:${s.seed}:${call}`) {
    called = `${s.round}:${s.seed}:${call}`;
    if (!call.startsWith('end')) splash(call);
    if (call === 'Go!') sounds.go();
    else sounds.tick();
  }
  if (s.phase !== 'play') before = s.phase;
  else if (call) before = 'play';
}

/** Updates the parts that change every second without rebuilding the page. */
function refresh(s: State): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-timer]')) el.textContent = String(s.left);
  if (s.phase !== 'play') return;
  const ring = document.querySelector<HTMLElement>('[data-ring]');
  if (ring) {
    ring.style.setProperty('--left', `${(s.left / GAMES[s.game!].seconds) * 100}%`);
    ring.classList.toggle('urgent', s.left <= 5 && s.left > 0);
  }
  // Both mascots share one scale, so whoever is ahead on the track is ahead.
  const most = Math.max(150, ...s.teams.map((t) => t.live * 1.1));
  for (let t = 0; t < s.teams.length; t++) {
    document.querySelector<HTMLElement>(`[data-runner="${t}"]`)?.style.setProperty('--at', String(Math.min(1, s.teams[t].live / most)));
    const number = document.querySelector<HTMLElement>(`[data-lane="${t}"]`);
    if (number) number.textContent = `${TEAMS[t].name} ${Math.round(s.teams[t].live)}`;
  }
  const best = Math.max(120, ...s.players.map((p) => p.live));
  for (const p of s.players) {
    const card = document.querySelector<HTMLElement>(`[data-player="${p.id}"]`);
    if (!card) continue;
    card.style.setProperty('--fill', `${Math.min(100, (p.live / best) * 100)}%`);
    card.classList.toggle('done', p.submitted);
    card.classList.toggle('away', !p.here);
  }
}

function muteButton(): HTMLElement {
  const button = h('button', { class: 'mute', type: 'button', 'aria-label': 'Sound on or off' }, soundOn() ? '🔊' : '🔇');
  button.addEventListener('click', () => {
    button.textContent = toggleSound() ? '🔊' : '🔇';
  });
  return button;
}

// ---- Home ---------------------------------------------------------------------------

function home(): HTMLElement {
  const code = h('input', {
    id: 'host-code',
    class: 'code-input',
    maxLength: 4,
    placeholder: 'Host code',
    autocomplete: 'off',
    spellcheck: false,
    type: 'password',
  });
  const create = (event: Event) => {
    event.preventDefault();
    if (!code.value.trim()) return toast('Type the host code first.');
    link.create(code.value.trim());
  };
  return h(
    'div',
    { class: 'intro' },
    h('h1', { class: 'logo' }, 'Team Rush'),
    h('div', { class: 'faceoff' }, pet(TEAMS[0].mascot, 'Tiger'), h('b', {}, 'vs'), pet(TEAMS[1].mascot, 'Penguin')),
    h(
      'form',
      { class: 'card', onsubmit: create },
      link.notice ? h('p', { class: 'error', role: 'alert' }, link.notice) : null,
      h('p', { class: 'note' }, 'This is the big screen. Put it on the TV or projector.'),
      h('div', { class: 'row' }, code, h('button', { type: 'submit' }, 'Open a room')),
    ),
    h('a', { class: 'back', href: '/' }, 'Back to Antler and Arrow'),
  );
}

// ---- The room -----------------------------------------------------------------------

function room(s: State): HTMLElement {
  const invite = invitation();
  const top = h(
    'header',
    { class: 'top-bar' },
    h('span', { class: 'mini-logo' }, 'Team Rush'),
    h(
      'div',
      { class: 'join' },
      h('span', {}, 'On your phone, open ', h('b', {}, invite?.typed ?? `${location.host}/rush`)),
      h('div', { class: 'tiles' }, ...[...link.code].map((letter) => h('span', {}, letter))),
      // Latecomers can still scan once the lobby's large code has gone.
      invite && s.phase !== 'lobby' ? h('button', { class: 'mute', type: 'button', onclick: () => enlarge(s.phase) }, 'QR') : null,
      muteButton(),
    ),
  );
  const body =
    s.phase === 'lobby'
      ? lobby(s)
      : s.phase === 'intro'
        ? intro(s)
        : s.phase === 'play'
          ? play(s)
          : s.phase === 'score'
            ? score(s)
            : final(s);
  return h('div', { class: 'stack' }, top, body);
}

function lobby(s: State): HTMLElement {
  const host = isHost(s);
  const newcomers = s.players.filter((p) => !seen.has(p.id));
  if (greeted && newcomers.length) sounds.join();
  greeted = true;
  const count = s.settings.teams;
  const rows = Math.ceil(count / 2);
  const camp = (team: number) => {
    const players = s.players.filter((p) => p.team === team);
    // Teams take turns left and right of the code. With three, the right one is as tall as both on the left.
    const row = count === 3 && team === 1 ? '1 / span 2' : String(Math.floor(team / 2) + 1);
    return h(
      'section',
      { class: `camp ${count > 2 ? 'small' : ''}`, style: `${colours(team)}; --col:${team % 2 === 0 ? 1 : 3}; --row:${row}` },
      h('header', {}, pet(TEAMS[team].mascot), h('h2', {}, `${TEAMS[team].name} (${players.length})`)),
      h(
        'div',
        { class: 'yard' },
        ...players.map((p) =>
          h(
            'div',
            { class: `player ${seen.has(p.id) ? '' : 'new'} ${p.here ? '' : 'away'}`, 'data-player': p.id },
            host
              ? h('button', { class: 'swap', type: 'button', title: `Move ${p.name} to the next team`, onclick: () => link.send({ type: 'move', player: p.id }) }, '⇄')
              : null,
            pet(p.pet),
            h('span', {}, p.name),
          ),
        ),
        players.length === 0 ? h('p', { class: 'empty' }, 'Waiting for players…') : null,
      ),
    );
  };
  const middle = scan(s);
  middle.style.cssText += `;--row:1 / span ${rows}`;
  const camps = h('div', { class: 'camps' }, ...Array.from({ length: count }, (_, t) => camp(t)), middle);
  for (const p of s.players) seen.add(p.id);
  const ready = s.players.length >= Math.max(s.minPlayers, count) && Array.from({ length: count }, (_, t) => s.players.some((p) => p.team === t)).every(Boolean);
  return h(
    'div',
    { class: 'stack' },
    camps,
    host
      ? h(
          'div',
          { class: 'dock' },
          h(
            'div',
            { class: 'rounds' },
            h('span', {}, 'Rounds'),
            ...ROUND_CHOICES.map((n) =>
              h(
                'button',
                { type: 'button', 'aria-pressed': String(n === s.settings.rounds), onclick: () => change(s, { rounds: n }) },
                String(n),
              ),
            ),
          ),
          h(
            'div',
            { class: 'rounds' },
            h('span', {}, 'Teams'),
            ...TEAM_CHOICES.map((n) =>
              h('button', { type: 'button', 'aria-pressed': String(n === count), onclick: () => change(s, { teams: n }) }, String(n)),
            ),
          ),
          h(
            'button',
            { class: 'quiet', type: 'button', onclick: () => choose(true) },
            s.settings.games.length === GAME_IDS.length ? `Games: all ${GAME_IDS.length}` : `Games: ${s.settings.games.length} of ${GAME_IDS.length}`,
          ),
          h('button', { class: 'quiet', type: 'button', onclick: () => link.send({ type: 'shuffle' }) }, 'Shuffle teams'),
          h('button', { class: 'go', type: 'button', disabled: !ready, onclick: () => link.send({ type: 'start' }) }, ready ? 'Start the match' : count > 2 ? `Each of the ${count} teams needs a player` : 'Each team needs a player'),
        )
      : h('p', { class: 'how' }, 'Waiting for the host screen to start.'),
  );
}

/** The track with every team's mascot on it. `at` is how far along each is, from 0 to 1. */
function field(at: number[], labels: string[], live = false): HTMLElement {
  return h(
    'div',
    { class: `field ${live ? 'live' : ''}`, style: `--lanes:${labels.length}` },
    ...labels.map((_, t) =>
      h(
        'div',
        { class: 'lane', style: colours(t) },
        h('span', { class: 'lane-score', 'data-lane': t }, labels[t]),
        h('div', { class: 'runner', 'data-runner': t, style: `--at:${at[t]}` }, pet(TEAMS[t].mascot, TEAMS[t].name)),
      ),
    ),
  );
}

/** Where each team is on the track for the whole match, from the given totals. */
function places(s: State, totals: number[]): number[] {
  const scale = Math.max(s.rounds * 100, ...s.teams.map((t) => t.total), 1);
  return totals.map((total) => Math.min(1, total / scale));
}

const standings = (s: State) => s.teams.map((t, i) => `${TEAMS[i].name} ${Math.round(t.total)}`);

const roundName = (s: State) =>
  s.test ? 'Test round' : s.game === SPECIAL_ID ? 'Special round' : `Round ${s.round} of ${s.rounds}`;

/** The big banner for a round that pays double. */
const doubleBanner = () => h('div', { class: 'double' }, 'DOUBLE POINTS');

function skip(s: State, label: string): HTMLElement | null {
  return isHost(s) ? h('button', { class: 'skip', type: 'button', onclick: () => link.send({ type: 'next' }) }, label) : null;
}

function intro(s: State): HTMLElement {
  const game = GAMES[s.game!];
  return h(
    'div',
    { class: 'show' },
    h('span', { class: 'round-pill' }, roundName(s)),
    h('h1', { class: 'shout' }, game.title),
    // No moving how-to for the special round: it would give the trick away.
    game.special
      ? h('div', { class: 'preview special' }, doubleBanner(), h('div', { class: 'count', 'data-timer': '' }, String(s.left)))
      : h('div', { class: 'preview' }, demo(game.id), h('div', { class: 'count', 'data-timer': '' }, String(s.left))),
    h('p', { class: 'how' }, game.how),
    field(places(s, s.teams.map((t) => t.total)), standings(s)),
    skip(s, 'Start now'),
  );
}

function play(s: State): HTMLElement {
  const game = GAMES[s.game!];
  const pit = (team: number) =>
    h(
      'div',
      { class: 'pit', style: colours(team) },
      ...s.players
        .filter((p: Player) => p.team === team && p.playing)
        .map((p: Player) =>
          h('div', { class: 'runner-card', 'data-player': p.id }, pet(p.pet), h('span', {}, p.name), h('div', { class: 'meter' }, h('i', {}))),
        ),
    );
  return h(
    'div',
    { class: 'stack' },
    h(
      'div',
      { class: 'live-head' },
      h('div', {}, h('span', { class: 'round-pill' }, roundName(s)), h('h1', { class: 'shout' }, game.title), game.special ? doubleBanner() : null),
      h('div', { class: 'ring', 'data-ring': '' }, h('b', { 'data-timer': '' }, String(s.left))),
    ),
    field(Array(s.teams.length).fill(0), s.teams.map((_, t) => TEAMS[t].name), true),
    h('div', { class: 'pits', style: `--n:${s.teams.length}` }, ...s.teams.map((_, t) => pit(t))),
    skip(s, 'End round'),
  );
}

/** After a test round: what each player counted and what it was worth, to judge the scoring. */
function tried(s: State): HTMLElement {
  const r = s.result!;
  const game = GAMES[r.game];
  once(`test:${s.seed}`, () => sounds.roundEnd());
  return h(
    'div',
    { class: 'show' },
    h('span', { class: 'round-pill' }, 'Test round'),
    h('h1', { class: 'shout' }, game.title),
    h('p', { class: 'how' }, `A count of ${game.par} is worth ${Math.round(points(game, game.par))} points. ${capOf(game)} points is the most for a round.`),
    h(
      'ul',
      { class: 'counts' },
      ...r.players.map((p) => {
        const player = s.players.find((other) => other.id === p.id);
        return h(
          'li',
          {},
          player ? pet(player.pet) : null,
          h('span', {}, player?.name ?? '?'),
          h('b', {}, `Counted ${p.raw}`),
          h('strong', {}, `${Math.round(p.points)} points`),
        );
      }),
    ),
    isHost(s)
      ? h(
          'div',
          { class: 'dock' },
          h('button', { class: 'go', type: 'button', onclick: () => link.send({ type: 'test', game: r.game }) }, 'Try it again'),
          h('button', { class: 'quiet', type: 'button', onclick: () => link.send({ type: 'next' }) }, 'Back to the lobby'),
        )
      : null,
  );
}

function score(s: State): HTMLElement {
  if (s.test) return tried(s);
  const r = s.result!;
  const best = r.best === null ? undefined : s.players.find((p) => p.id === r.best);
  const top = leaders(r.teams);
  const winner = top.length === 1 ? top[0] : null;
  const first = once(`score:${s.round}:${s.seed}`, () => {
    sounds.roundEnd();
    if (winner !== null) confetti(70, [TEAMS[winner].colour, '#ffffff', '#ffd43b']);
  });
  const totals = s.teams.map((t) => t.total);
  // The first time, the mascots start where they were and run to where they are now.
  const track = field(places(s, first ? totals.map((total, i) => total - (s.teams[i].last ?? 0)) : totals), standings(s));
  if (first) {
    setTimeout(() => {
      places(s, totals).forEach((at, t) => track.querySelector<HTMLElement>(`[data-runner="${t}"]`)?.style.setProperty('--at', String(at)));
    }, 500);
  }
  return h(
    'div',
    { class: 'show' },
    h('span', { class: 'round-pill' }, GAMES[r.game].special ? `Special round: ${GAMES[r.game].title}` : `${GAMES[r.game].title}, round ${s.round} of ${s.rounds}`),
    h('h1', { class: 'shout' }, winner === null ? "It's a tie!" : `${TEAMS[winner].name} take the round!`),
    h(
      'div',
      { class: 'round-scores' },
      ...r.teams.map((_, t) => {
        const number = h('strong', {}, String(Math.round(r.teams[t])));
        if (first) countUp(number, r.teams[t]);
        return h('div', { class: winner === t ? 'winner' : '', style: colours(t) }, h('span', {}, TEAMS[t].name), number);
      }),
    ),
    track,
    best ? h('div', { class: 'best' }, pet(best.pet), h('span', { class: 'how' }, `${best.name} was the best this round`)) : null,
    skip(s, 'Next'),
  );
}

function final(s: State): HTMLElement {
  const f = s.final!;
  once(`final:${s.seed}`, () => {
    sounds.fanfare();
    confetti(180);
    setTimeout(() => confetti(120), 1400);
  });
  const champions = f.winner === null ? leaders(f.totals) : [f.winner];
  return h(
    'div',
    { class: 'show' },
    h('h1', { class: 'shout' }, f.winner === null ? "It's a draw!" : `${TEAMS[f.winner].name} win!`),
    h(
      'div',
      { class: 'round-scores' },
      ...f.totals.map((_, t) =>
        h('div', { class: f.winner === t ? 'winner' : '', style: colours(t) }, h('span', {}, TEAMS[t].name), h('strong', {}, String(Math.round(f.totals[t])))),
      ),
    ),
    h(
      'div',
      { class: 'finale' },
      h('div', { class: 'row' }, ...champions.map((t) => h('div', { class: 'champion' }, pet(TEAMS[t].mascot, TEAMS[t].name)))),
      podium(f.mvps, s.players),
    ),
    isHost(s) ? h('button', { class: 'go', type: 'button', onclick: () => link.send({ type: 'next' }) }, 'Back to the lobby') : null,
  );
}

// ---- Start --------------------------------------------------------------------------

link.resume();
draw();
