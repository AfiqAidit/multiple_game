// Team Rush on a phone (or laptop). The whole page wears the team's colour. Names
// come from other people, so they are only ever set as plain text, never as HTML.
import { h, toast } from '../party/dom';
import { invitedCode } from '../party/invite';
import './style.css';
import { demo } from './demo';
import { buzz, confetti, countUp, replay, splash } from './fx';
import { GAMES, SPECIAL_ID, type GameId } from './games';
import { Link, type State } from './link';
import { CHOICES, petUrl, PETS } from './pets';
import { startBalloon } from './play/balloon';
import { startBar } from './play/bar';
import { startMaths } from './play/maths';
import { startMemory } from './play/memory';
import { startOdd } from './play/odd';
import { startPop } from './play/pop';
import { startSwipe } from './play/swipe';
import { startTap } from './play/tap';
import { startTrick } from './play/trick';
import type { Round, Start } from './play/types';
import { podium } from './podium';
import { capOf, leaders, points, TEAMS } from './teams';

const NAME_KEY = 'rush-name';
const PET_KEY = 'rush-pet';
const root = document.getElementById('app')!;

type Player = State['players'][number];

const STARTERS: Record<GameId, Start<any>> = {
  tap: startTap,
  memory: startMemory,
  maths: startMaths,
  odd: startOdd,
  bar: startBar,
  pop: startPop,
  swipe: startSwipe,
  balloon: startBalloon,
  trick: startTrick,
};

const link = new Link('player', 'rush-player', () => draw(), toast);
/** The room code from a scanned QR code, if this page was opened that way. */
const invited = invitedCode(location.search);

// ---- The player's pet ------------------------------------------------------------

/** The pet this person chose, or null to let the room pick one. */
let chosen: number | null = (() => {
  const saved = localStorage.getItem(PET_KEY);
  return saved !== null && CHOICES.includes(Number(saved)) ? Number(saved) : null;
})();
/** The room and place the choice has been sent for. */
let petSent = '';
let picking = false;

const pet = (index: number, alt = '') => h('img', { src: petUrl(index), alt });

function choose(index: number): void {
  chosen = index;
  localStorage.setItem(PET_KEY, String(index));
}

function picker(current: number | null, then: (index: number) => void): HTMLElement {
  const buttons = CHOICES.map((index) => {
    const button = h('button', { type: 'button', 'aria-label': PETS[index], 'aria-pressed': String(index === current) }, pet(index));
    button.addEventListener('click', () => {
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
      then(index);
    });
    return button;
  });
  return h('div', { class: 'picker' }, ...buttons);
}

// ---- Keeping the phone awake -----------------------------------------------------

let awake: WakeLockSentinel | null = null;
async function keepAwake(): Promise<void> {
  try {
    if (!awake || awake.released) awake = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    // Not allowed, or not supported: the phone may dim, and the game still works.
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && link.inRoom) void keepAwake();
});

// ---- The game being played -------------------------------------------------------

interface Run {
  key: string;
  round: Round;
  deadline: number;
  timer: number;
  finished: boolean;
  input: unknown;
  resent: number;
  score: number;
  /** The score last sent for the live bars, and when. */
  lastSent: number;
  lastSend: number;
}
let run: Run | null = null;

function endRun(): void {
  if (!run) return;
  clearInterval(run.timer);
  run.round.stop();
  run = null;
}

function startRun(s: State, me: Player, stage: HTMLElement): void {
  const game = GAMES[s.game!];
  const puzzle = game.make(s.seed, s.teams.length);
  const key = `${s.round}:${s.seed}`;
  const state: Run = {
    key,
    round: null as unknown as Round,
    // Joining part-way (after a refresh) still ends when the room says it ends.
    deadline: performance.now() + s.left * 1000,
    timer: 0,
    finished: false,
    input: null,
    resent: 0,
    score: 0,
    lastSent: 0,
    lastSend: 0,
  };
  const scoreNow = (): number => {
    const clean = game.clean(state.round.input());
    return clean ? game.score(puzzle, clean, me.team) : 0;
  };
  const finish = (): void => {
    if (state.finished) return;
    state.finished = true;
    state.round.stop();
    state.input = state.round.input();
    link.send({ type: 'result', input: state.input });
    const earned = Math.round(points(game, scoreNow()));
    stage.replaceChildren(
      h(
        'div',
        { class: 'waiting' },
        pet(me.pet),
        h('strong', {}, `+${earned}`),
        h('p', { class: 'on-colour' }, `points for the ${TEAMS[me.team].name}. Waiting for the others…`),
      ),
    );
    if (earned >= 100) confetti(40);
    buzz([30, 40, 60]);
  };
  state.round = STARTERS[s.game!](stage, puzzle, finish, me.team);
  state.timer = window.setInterval(() => {
    if (!state.finished) {
      state.score = scoreNow();
      const now = performance.now();
      // The big screen's live race only needs an update a couple of times a second.
      if (state.score !== state.lastSent && now - state.lastSend > 450) {
        state.lastSent = state.score;
        state.lastSend = now;
        link.send({ type: 'progress', score: state.score });
      }
      const pill = document.querySelector<HTMLElement>('[data-score]');
      if (pill && pill.textContent !== String(state.score)) {
        pill.textContent = String(state.score);
        replay(pill, 'bump');
      }
      if (now >= state.deadline) finish();
    }
    updateTimers();
  }, 150);
  run = state;
}

/** Keeps the countdown moving between updates from the room. */
function updateTimers(): void {
  const s = link.state;
  if (!s) return;
  const playing = s.phase === 'play';
  const exact = run && playing ? Math.max(0, (run.deadline - performance.now()) / 1000) : s.left;
  const left = Math.ceil(exact);
  for (const el of document.querySelectorAll<HTMLElement>('[data-timer]')) el.textContent = String(left);
  const ring = document.querySelector<HTMLElement>('[data-ring]');
  if (ring && s.game) {
    ring.style.setProperty('--left', `${(exact / GAMES[s.game].seconds) * 100}%`);
    ring.classList.toggle('urgent', left <= 5 && left > 0);
  }
}

// ---- 3, 2, 1, Go! ------------------------------------------------------------------

let called = '';
let before = '';

function countIn(s: State): void {
  // The special round starts quietly: its rules are the first thing to read.
  if (s.game === SPECIAL_ID) return void (before = s.phase);
  const call =
    s.phase === 'intro' && s.left > 0 && s.left <= 3
      ? String(s.left)
      : s.phase === 'play' && before === 'intro'
        ? 'Go!'
        : '';
  if (call && called !== `${s.round}:${s.seed}:${call}`) {
    called = `${s.round}:${s.seed}:${call}`;
    splash(call);
    buzz(call === 'Go!' ? [40, 30, 80] : 30);
  }
  if (s.phase !== 'play') before = s.phase;
  else if (call) before = 'play';
}

// ---- Screens -----------------------------------------------------------------------

let signature = '';
const seenMates = new Set<number>();
const celebrated = new Set<string>();

function draw(): void {
  const s = link.state;
  const me = s?.players.find((p) => p.id === link.you);
  const team = me && TEAMS[me.team];
  const style = document.documentElement.style;
  if (team) {
    style.setProperty('--team', team.colour);
    style.setProperty('--team-deep', team.deep);
  } else {
    style.removeProperty('--team');
    style.removeProperty('--team-deep');
  }

  // Leaving the play phase ends the game on this phone.
  if (run && (!s || s.phase !== 'play' || run.key !== `${s.round}:${s.seed}`)) endRun();
  // A result that did not get through, because the connection dropped, is sent again.
  if (run?.finished && s?.phase === 'play' && me && !me.submitted && run.resent < 6) {
    run.resent++;
    link.send({ type: 'result', input: run.input });
  }
  if (link.inRoom) void keepAwake();
  // The pet chosen on the first page is sent once the room has a place for us.
  const place = `${link.code}:${link.you}`;
  if (me && chosen !== null && petSent !== place) {
    petSent = place;
    if (me.pet !== chosen) link.send({ type: 'pet', pet: chosen });
  }

  const view = !link.inRoom
    ? ['home', link.notice, link.unlocked]
    : !s
      ? ['joining']
      : s.phase === 'play'
        ? ['play', s.round, s.seed, me?.playing]
        : [s.phase, { ...s, left: 0 }, picking];
  const sig = JSON.stringify([view, link.lost, link.you]);
  if (sig !== signature) {
    signature = sig;
    const body = !link.inRoom ? home() : !s || !me ? h('p', { class: 'banner' }, 'Joining…') : phase(s, me);
    root.replaceChildren(...(link.lost ? [h('p', { class: 'banner' }, 'Connection lost. Reconnecting…')] : []), body);
    if (s?.phase === 'play' && me?.playing && !run) startRun(s, me, document.getElementById('stage')!);
  }
  if (s) countIn(s);
  updateTimers();
}

function faceoff(): HTMLElement {
  return h('div', { class: 'faceoff' }, pet(TEAMS[0].mascot, 'Tiger'), h('b', {}, 'vs'), pet(TEAMS[1].mascot, 'Penguin'));
}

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
    class: 'code-input',
    maxLength: 4,
    placeholder: 'Room code',
    autocomplete: 'off',
    spellcheck: false,
    autocapitalize: 'characters',
    value: invited ?? '',
  });
  const join = (event: Event) => {
    event.preventDefault();
    const value = code.value.trim().toUpperCase();
    if (!value) return toast('Type the room code first.');
    const who = name.value.trim() || 'Player';
    localStorage.setItem(NAME_KEY, name.value.trim());
    link.join(who, value);
  };
  return h(
    'div',
    { class: 'intro' },
    h('h1', { class: 'logo' }, 'Team Rush'),
    faceoff(),
    h(
      'form',
      { class: 'card', onsubmit: join },
      link.unlocked
        ? h('p', { class: 'error', role: 'alert' }, 'That is the host code. Open /screen on the big screen to start a room, then type its 4-letter code here.')
        : link.notice
          ? h('p', { class: 'error', role: 'alert' }, link.notice)
          : null,
      invited && !link.notice ? h('p', { class: 'note' }, 'You scanned in! Add your name, pick a pet and join.') : null,
      name,
      h('h3', {}, 'Pick your pet'),
      picker(chosen, choose),
      h('div', { class: 'row' }, code, h('button', { type: 'submit' }, 'Join')),
    ),
  );
}

function phase(s: State, me: Player): HTMLElement {
  if (s.phase === 'lobby') return lobby(s, me);
  if (s.phase === 'intro') return intro(s, me);
  if (s.phase === 'play') return play(s, me);
  if (s.phase === 'score') return score(s, me);
  return final(s, me);
}

function lobby(s: State, me: Player): HTMLElement {
  const team = TEAMS[me.team];
  const big = h('button', { class: 'big-pet', type: 'button', 'aria-label': 'Cheer' }, pet(me.pet));
  big.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    link.send({ type: 'cheer' });
    replay(big, 'hop');
    buzz(25);
  });
  const show = (open: boolean) => () => {
    picking = open;
    draw();
  };
  const mates = s.players.filter((p) => p.team === me.team);
  const roster = h(
    'div',
    { class: 'roster' },
    ...mates.map((p) => {
      const fresh = !seenMates.has(p.id);
      seenMates.add(p.id);
      return h('div', { class: `mate ${fresh ? 'new' : ''}` }, pet(p.pet), h('span', {}, p.id === me.id ? 'You' : p.name));
    }),
  );
  return h(
    'div',
    { class: 'intro' },
    h('h2', { class: 'shout' }, `You're a ${team.one}!`),
    big,
    h('p', { class: 'on-colour' }, 'Tap your pet to cheer on the big screen.'),
    picking
      ? h(
          'div',
          { class: 'card' },
          h('h3', {}, 'Pick your pet'),
          picker(me.pet, (index) => {
            choose(index);
            picking = false;
            link.send({ type: 'pet', pet: index });
            draw();
          }),
          h('button', { class: 'quiet', type: 'button', onclick: show(false) }, 'Keep this one'),
        )
      : h(
          'div',
          { class: 'card' },
          h('h3', {}, `Team ${team.name}`),
          roster,
          h(
            'div',
            { class: 'row even' },
            h('button', { class: 'quiet', type: 'button', onclick: show(true) }, 'Change pet'),
            h('button', { class: 'quiet', type: 'button', onclick: () => link.leave() }, 'Leave'),
          ),
          h('p', { class: 'note' }, `You're in room ${link.code}. The host starts the match.`),
        ),
  );
}

function intro(s: State, me: Player): HTMLElement {
  picking = false;
  const game = GAMES[s.game!];
  // No moving how-to for the special round: it would give the trick away.
  const special = game.special !== undefined;
  return h(
    'div',
    { class: 'intro' },
    h('span', { class: 'round-pill' }, s.test ? 'Test round' : special ? 'Special round' : `Round ${s.round} of ${s.rounds}`),
    h('h2', { class: 'shout' }, game.title),
    special
      ? h('div', { class: 'card special' }, h('div', { class: 'double' }, 'DOUBLE POINTS'), h('p', {}, game.how))
      : h('div', { class: 'card' }, demo(game.id), h('p', {}, game.how)),
    h('div', { class: 'count', 'data-timer': '' }, String(s.left)),
    me.playing ? null : h('p', { class: 'on-colour' }, 'You join from the next round.'),
  );
}

function play(s: State, me: Player): HTMLElement {
  const game = GAMES[s.game!];
  if (!me.playing) {
    return h(
      'div',
      { class: 'intro' },
      h('h2', { class: 'shout' }, game.title),
      h('p', { class: 'on-colour' }, 'This round has started. You join from the next one!'),
      h('div', { class: 'count', 'data-timer': '' }, String(s.left)),
    );
  }
  return h(
    'section',
    { class: 'play' },
    h(
      'header',
      { class: 'hud' },
      pet(me.pet),
      h('div', { class: 'score-pill', 'data-score': '' }, '0'),
      h('div', { class: 'ring', 'data-ring': '' }, h('b', { 'data-timer': '' }, String(s.left))),
    ),
    h('div', { class: 'game-title' }, game.title),
    h('div', { id: 'stage', class: 'stage' }),
  );
}

/** After a test round: only your own count and what it was worth. */
function tried(s: State, me: Player): HTMLElement {
  const r = s.result!;
  const game = GAMES[r.game];
  const mine = r.players.find((p) => p.id === me.id);
  return h(
    'div',
    { class: 'results' },
    h('h2', { class: 'shout' }, `${game.title} tried!`),
    mine ? h('div', { class: 'gain' }, pet(me.pet), h('strong', {}, `+${Math.round(mine.points)}`)) : h('p', { class: 'on-colour' }, 'You sat this one out.'),
    h(
      'div',
      { class: 'card' },
      mine ? h('h3', {}, `You counted ${mine.raw}`) : null,
      h('p', { class: 'note' }, `A count of ${game.par} is worth ${Math.round(points(game, game.par))} points, and ${capOf(game)} is the most.`),
      h('p', { class: 'note' }, 'The host can run it again.'),
    ),
  );
}

function score(s: State, me: Player): HTMLElement {
  if (s.test) return tried(s, me);
  const r = s.result!;
  const mine = r.players.find((p) => p.id === me.id);
  const best = r.best === null ? undefined : s.players.find((p) => p.id === r.best);
  const first = leaders(r.teams);
  const won = first.length === 1 && first[0] === me.team;
  const title = first.length > 1 ? "It's a tie!" : won ? `${TEAMS[me.team].name} take it!` : `${TEAMS[first[0]].name} take it`;
  const top = Math.max(100, ...r.teams);
  const gain = h('strong', {}, mine ? `+${Math.round(mine.points)}` : '');
  const key = `score:${s.round}:${s.seed}`;
  if (!celebrated.has(key)) {
    celebrated.add(key);
    if (mine) {
      const number = h('span', {});
      gain.replaceChildren('+', number);
      countUp(number, mine.points);
    }
    if (won) {
      confetti(60);
      buzz([60, 40, 60]);
    }
  }
  return h(
    'div',
    { class: 'results' },
    h('h2', { class: 'shout' }, title),
    mine ? h('div', { class: 'gain' }, pet(me.pet), gain) : h('p', { class: 'on-colour' }, 'You sat this one out.'),
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'tubes' },
        ...r.teams.map((_, t) => {
          const team = TEAMS[t];
          return h(
            'div',
            { class: 'tube', style: `--side:${team.colour}; --level:${(r.teams[t] / top) * 100}%` },
            h('div', { class: 'tube-glass' }, h('span', {})),
            h('strong', {}, String(Math.round(r.teams[t]))),
            h('span', {}, team.name),
            h('small', {}, `${Math.round(s.teams[t].total)} in total`),
          );
        }),
      ),
      best ? h('div', { class: 'best' }, pet(best.pet), h('span', {}, `${best.id === me.id ? 'You were' : `${best.name} was`} the best this round`)) : null,
    ),
  );
}

function final(s: State, me: Player): HTMLElement {
  const f = s.final!;
  const won = f.winner === me.team;
  const title = f.winner === null ? "It's a draw!" : won ? 'You win!' : `${TEAMS[f.winner].name} win`;
  const key = `final:${s.seed}`;
  if (won && !celebrated.has(key)) {
    celebrated.add(key);
    confetti(140);
    buzz([80, 50, 80, 50, 200]);
  }
  return h(
    'div',
    { class: 'results' },
    h('h2', { class: 'shout' }, title),
    won ? h('div', { class: 'champion' }, pet(me.pet)) : null,
    h(
      'div',
      { class: 'card' },
      h('h3', {}, f.totals.map((total, t) => `${TEAMS[t].name} ${Math.round(total)}`).join(', ')),
      h('p', { class: 'note' }, 'Top players'),
      podium(f.mvps, s.players),
    ),
    h('p', { class: 'on-colour' }, 'The host starts the next match.'),
  );
}

// ---- Start -------------------------------------------------------------------------

link.resume(invited);
draw();
