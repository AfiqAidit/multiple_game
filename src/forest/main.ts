// The player's side of the game: sends what you press to the room, and draws what
// the room says is happening.
import { createDirector, crunchCues, endCues, shotCues, type Listener as Ear } from '../audio/director';
import { connectOnline, connectPractice, type Connection, type Listener } from '../client/connection';
import { renderMenu, showError, type Ending, type Joined, type Lobby } from '../client/menu';
import { isTouch } from '../client/device';
import { bindGraphics, createSlowWatch } from '../client/graphicsSettings';
import { createSound } from '../client/soundSettings';
import { createTouch } from '../client/touch';
import { createView } from '../client/view';
import { Input } from '../input';
import {
  CODE_LENGTH,
  RELOAD,
  type ClientMessage,
  type ServerMessage,
  type Settings,
  type Use,
} from '../net/protocol';
import { Timeline, type Pose } from '../net/timeline';
import '../style.css';
import '../client/hunger.css';
import '../client/reload.css';
import type { Look, Role } from './game';
import { createHud } from './hud';
import { DEFAULT_HUNGER, type HungerSetting, type Point } from './hunger';
import { createForest, PLAY_RADIUS } from './layout';
import { DURATION } from './mover';
import { promptFor } from './prompt';
import { loadAssets } from './render/assets';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Keeps your place if the page is refreshed. Separate for every browser tab. */
const SESSION = 'antler-room';
const NAME = 'antler-name';
const RETRIES = 8;
/**
 * Some web hosts stop a program that hears nothing for 15 minutes, which a
 * quiet lobby could reach.
 */
const KEEP_AWAKE_MS = 4 * 60 * 1000;
/** Where the host code is kept, so a refresh stays in host mode. */
const HOST = 'antler-host';
/** The host's choices from last time, used again for the next room. */
const SETTINGS = 'antler-settings';
const HOST_DOWN =
  'Cannot reach the game host. Try again in a minute. If it still fails, the free hosting limit may be used up.';
/** Said once, to someone who is now out of the round. */
const WATCH_HINT = isTouch ? ' Fly around with the stick.' : ' Fly around with W A S D.';
/** What the corner hint shows in place of a key on a touch screen. */
const TOUCH_KEY: Record<string, string> = { E: 'Use', F: '' };

interface Round {
  you: number;
  role: Role;
  looks: Look[];
  timeline: Timeline;
  state: Extract<ServerMessage, { type: 'state' }> | null;
  /** Where the mushrooms are growing now. */
  mushrooms: Point[];
  /** Mushrooms this deer has eaten so far. */
  meals: number;
  /** Set when a mushroom was just eaten, until the deer has finished grazing. */
  fed: boolean;
  /** Whether the camera has been turned to face the same way as your character. */
  aimed: boolean;
  /** Set once you are caught: where your free camera is. */
  watching?: { x: number; y: number; z: number };
}

/** Browser storage can be blocked, and the game works without it. */
const storage = {
  read(store: 'sessionStorage' | 'localStorage', key: string): string | null {
    try {
      return window[store].getItem(key);
    } catch {
      return null;
    }
  },
  write(store: 'sessionStorage' | 'localStorage', key: string, value: string | null): void {
    try {
      if (value === null) window[store].removeItem(key);
      else window[store].setItem(key, value);
    } catch {
      // Nothing to do: the setting is only a convenience.
    }
  },
};

async function main() {
  const loading = $('loading');
  const assets = await loadAssets((done, total) => (loading.textContent = `Loading ${done} of ${total}…`));
  const forest = createForest();
  const view = createView($('game'), forest, assets);
  const graphics = bindGraphics(view.setQuality, isTouch);
  const struggling = createSlowWatch();
  const hud = createHud();
  const sound = createSound();
  const director = createDirector();
  /** Whether the final chase has been announced. */
  let chasing = false;
  /** Where sounds are heard from: your character, or your camera once caught. */
  let ear: Ear = { x: 0, z: 0, yaw: 0 };

  let connection: Connection | null = null;
  let joined: Joined | null = null;
  let lobby: Lobby | null = null;
  let ending: Ending | null = null;
  let round: Round | null = null;
  let practice = false;
  let retries = 0;
  /** The host code, once the server has accepted it. */
  let password = storage.read('sessionStorage', HOST);
  /** What was typed in the room code box. */
  let attempt = '';
  /** Whether a new room still needs the host's choices from last time. */
  let restore = false;
  let retryTimer = 0;
  let use: Use | undefined;
  let sent = '';
  let sentAt = 0;

  const refresh = () =>
    renderMenu({ joined, lobby, ending, practice, role: round?.role ?? null, playing: input.playing });

  const input: Input = new Input(
    view.canvas,
    (code) => {
      if (code === 'KeyM') hud.toast(sound.toggle() ? 'Sound on' : 'Sound off', 'warn');
      if (round?.role === 'hunter' && code === 'Space') shoot();
      if (round?.role !== 'deer') return;
      if (code === 'KeyE') use = 'use';
      if (code === 'KeyF') use = 'headbutt';
      if (code === 'KeyQ') use = 'look';
    },
    (playing) => {
      if (!playing) $('enter').textContent = 'Back to the game';
      refresh();
    },
    isTouch,
  );

  /** Asks the room to fire. The room decides whether it was allowed and what it hit. */
  const shoot = () => {
    const state = round?.state;
    if (!round || !state?.hunter || !input.playing) return;
    if (state.headStart > 0 || state.chase > 0 || state.hunter.bolts === 0 || state.hunter.reload > 0) return;
    connection?.send({ type: 'shoot', yaw: input.yaw, pitch: input.pitch, at: round.timeline.time });
  };
  /** The button the corner hint is about, for the touch controls to point out. */
  let hot: Use | undefined;
  const touch = isTouch
    ? createTouch(input, {
        use: (kind) => {
          if (round?.role === 'deer') use = kind;
        },
        fire: shoot,
        menu: () => input.stop(),
      })
    : null;
  view.canvas.addEventListener('mousedown', (event) => {
    // The click that captures the mouse must not also fire.
    if (event.button === 0 && input.locked) shoot();
  });

  const endRound = () => {
    round = null;
    use = undefined;
    view.clear();
    hud.hide();
    $('prompt').hidden = true;
    input.stop();
  };

  /** Leaves any room and goes back to the first screen. */
  const reset = (message = '') => {
    clearTimeout(retryTimer);
    connection?.close();
    connection = null;
    joined = lobby = ending = null;
    practice = false;
    retries = 0;
    endRound();
    storage.write('sessionStorage', SESSION, null);
    showError(message);
    refresh();
  };

  /** Sends the host's choices from last time. The server checks them again. */
  const restoreSettings = () => {
    try {
      const saved = JSON.parse(storage.read('localStorage', SETTINGS) ?? 'null') as Settings | null;
      // Choices saved by an older version of the game have no hunger setting, and are ignored.
      if (saved && typeof saved.hunger === 'number') {
        connection?.send({ type: 'settings', hunters: saved.hunters, hunger: saved.hunger });
      }
    } catch {
      // Unreadable choices are ignored and the usual ones apply.
    }
  };

  const disarmReset = () => {
    delete $('reset-scores').dataset.armed;
    $('reset-scores').textContent = 'Reset scores';
  };

  /** Your name as the room knows it, which may have a number added. */
  const myName = () => lobby?.players.find((p) => p.id === joined?.you)?.name;

  const listener: Listener = {
    message(message) {
      if (message.type === 'joined') {
        joined = message;
        retries = 0;
        showError('');
        // Any round in progress is sent again straight after this.
        endRound();
        if (!practice) {
          const place = { code: message.code, token: message.token };
          storage.write('sessionStorage', SESSION, JSON.stringify(place));
        }
      } else if (message.type === 'lobby') {
        lobby = message;
        disarmReset();
        if (restore && message.host === joined?.you) {
          restore = false;
          restoreSettings();
        }
      } else if (message.type === 'start') {
        ending = null;
        director.reset();
        chasing = false;
        round = {
          you: message.you,
          role: message.role,
          looks: message.looks,
          timeline: new Timeline(),
          state: null,
          mushrooms: [],
          meals: 0,
          fed: false,
          aimed: false,
        };
        view.populate(message.looks, message.you, message.role, message.names);
        hud.show();
        $('enter').textContent = message.role === 'deer' ? 'Enter as deer' : 'Enter as hunter';
      } else if (message.type === 'state') {
        if (!round) return;
        const first = round.state === null;
        round.state = message;
        round.timeline.push(message.time, message.actors);
        round.mushrooms = message.mushrooms.map(([x, z]) => ({ x, z }));
        if (message.deer) {
          // No message for mushrooms eaten before reconnecting.
          if (message.deer.meals > round.meals && !first) {
            hud.toast('Mushroom eaten');
            hud.fed();
            round.fed = true;
            navigator.vibrate?.(60);
          }
          round.meals = message.deer.meals;
        }
        if (message.chase > 0 && !chasing) {
          chasing = true;
          hud.toast(
            round.role === 'hunter' ? 'Out of bolts! Survive for 1 minute.' : 'The hunters are out of bolts. Hunt them!',
            'alert',
          );
        }
        return;
      } else if (message.type === 'shot') {
        if (!round) return;
        const mine = round.role === 'hunter' && message.shooter === round.you;
        view.shot(message.from, message.to, message.outcome, mine);
        // Deer playing on are only told about catches, so they cannot count bolts from the screen.
        const detailed = round.role === 'hunter' || round.watching !== undefined;
        sound.play(shotCues(message, ear, mine, detailed));
        if (!detailed && message.outcome !== 'caught') return;
        const who = mine ? 'You' : message.by;
        const caughtMe = message.victim === myName();
        const victim = caughtMe ? 'you' : message.victim;
        if (message.outcome === 'friend') {
          // The friend says ouch. Everyone else is told whom the bolt hit.
          const text = caughtMe ? 'Ouch!' : mine ? `You hit ${message.victim ?? 'a hunter'}!` : `${message.by} hit ${message.victim ?? 'a hunter'}`;
          hud.toast(text, 'warn');
          return;
        }
        hud.toast(
          message.outcome === 'caught'
            ? `${who} caught ${victim}!${caughtMe ? WATCH_HINT : ''}`
            : message.outcome === 'deer'
              ? `${who} shot an ordinary deer`
              : `${who} missed`,
          message.outcome === 'caught' ? 'alert' : 'warn',
        );
        return;
      } else if (message.type === 'crunch') {
        // Only hunters are told: a deer player ate a mushroom there.
        if (round) sound.play(crunchCues(ear, message.x, message.z));
        return;
      } else if (message.type === 'starved') {
        if (!round) return;
        view.impact(message.at);
        const me = myName();
        hud.toast(message.name === me ? `You starved!${WATCH_HINT}` : `${message.name} starved`, 'alert');
        sound.play([{ sound: 'caught', gain: 0.6, pan: 0 }]);
        return;
      } else if (message.type === 'tackle') {
        if (!round) return;
        view.impact(message.at);
        const me = myName();
        const victim = message.hunter === me ? 'you' : message.hunter;
        const hint = message.hunter === me ? WATCH_HINT : '';
        hud.toast(`${message.by === me ? 'You' : message.by} knocked down ${victim}!${hint}`, 'alert');
        sound.play([{ sound: 'caught', gain: 0.6, pan: 0 }]);
        return;
      } else if (message.type === 'end') {
        ending = message;
        // A hunter practising alone neither wins nor loses.
        if (round && !(practice && message.results.every((r) => r.role === 'hunter'))) sound.play(endCues(message.reason, round.role));
        endRound();
      } else if (message.type === 'unlocked') {
        // Only asked to check the password, so the line is no longer needed.
        connection?.close();
        connection = null;
        hostMode(attempt);
      } else if (message.type === 'error') {
        if (message.fatal) return reset(message.message);
        showError(message.message);
        return;
      }
      refresh();
    },

    lost() {
      const saved = storage.read('sessionStorage', SESSION);
      if (!saved || retries >= RETRIES) return reset(HOST_DOWN);
      retries++;
      input.stop();
      showError('Connection lost. Reconnecting…');
      retryTimer = window.setTimeout(() => rejoin(saved), 2000);
    },
  };

  const playerName = () => {
    const name = $<HTMLInputElement>('name').value.trim();
    if (name) storage.write('localStorage', NAME, name);
    return name || 'Player';
  };

  const open = (hello: ClientMessage) => {
    connection?.close();
    practice = false;
    connection = connectOnline(hello, listener);
  };

  function rejoin(saved: string) {
    try {
      const { code, token } = JSON.parse(saved) as { code: string; token: string };
      open({ type: 'join', code, token, name: playerName() });
    } catch {
      reset();
    }
  }

  const rehearse = (role: Role, chase = false) => {
    reset();
    practice = true;
    connection = connectPractice(playerName(), role, listener, chase);
  };

  const click = (id: string, action: () => void) =>
    $(id).addEventListener('click', () => {
      $(id).blur();
      action();
    });

  const codeBox = $<HTMLInputElement>('code');
  /** Room codes and the host code are both this short, in letters and numbers. */
  const keepToCode = () => {
    const kept = codeBox.value.replace(/[^a-z0-9]/gi, '').slice(0, CODE_LENGTH);
    if (kept !== codeBox.value) codeBox.value = kept;
  };
  codeBox.addEventListener('input', keepToCode);

  const hostMode = (code: string | null) => {
    password = code;
    storage.write('sessionStorage', HOST, code);
    codeBox.value = '';
    $('host-tools').hidden = code === null;
    showError('');
  };

  click('create', () => {
    showError('');
    restore = true;
    open({ type: 'create', name: playerName(), password: password ?? '' });
  });

  $('join-form').addEventListener('submit', (event) => {
    event.preventDefault();
    // The host code is typed here too, and the server tells the two apart.
    attempt = codeBox.value;
    if (!attempt) return showError('Enter the room code.');
    // Typing the host code a second time leaves host mode.
    if (attempt.toUpperCase() === password?.toUpperCase()) {
      connection?.close();
      connection = null;
      return hostMode(null);
    }
    showError('');
    open({ type: 'join', code: attempt, name: playerName() });
  });
  click('practice-deer', () => rehearse('deer'));
  click('practice-hunter', () => rehearse('hunter'));
  click('practice-chase', () => rehearse('deer', true));
  click('shuffle', () => connection?.send({ type: 'shuffle' }));
  $('players').addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    if (button) connection?.send({ type: 'pick', player: Number(button.dataset.player) });
  });
  click('start', () => {
    showError('');
    connection?.send({ type: 'start' });
  });
  click('enter', () => input.start());

  const changeSettings = () => {
    const number = (id: string) => Number($<HTMLSelectElement>(id).value);
    const settings = { hunters: number('hunter-count'), hunger: number('hunger-speed') as HungerSetting };
    storage.write('localStorage', SETTINGS, JSON.stringify(settings));
    connection?.send({ type: 'settings', ...settings });
  };
  for (const id of ['hunter-count', 'hunger-speed']) $(id).addEventListener('change', changeSettings);
  // Scores cannot be brought back, so resetting takes a second click.
  click('reset-scores', () => {
    const button = $('reset-scores');
    if (button.dataset.armed) {
      connection?.send({ type: 'reset-scores' });
      disarmReset();
    } else {
      button.dataset.armed = 'yes';
      button.textContent = 'Confirm reset';
    }
  });
  for (const id of ['leave', 'quit']) {
    click(id, () => {
      connection?.send({ type: 'leave' });
      reset();
    });
  }

  $<HTMLInputElement>('name').value = storage.read('localStorage', NAME) ?? '';
  codeBox.value = new URLSearchParams(location.search).get('room') ?? '';
  keepToCode();
  $('host-tools').hidden = password === null;
  loading.hidden = true;
  $('app').hidden = false;
  refresh();
  const saved = storage.read('sessionStorage', SESSION);
  if (saved) rejoin(saved);
  setInterval(() => {
    if (!practice) connection?.send({ type: 'ping' });
  }, KEEP_AWAKE_MS);

  /** Sends your controls when they change, and now and then so the room knows you are there. */
  const sendInput = (now: number) => {
    if (!round || !connection) return;
    const { forward, right, run, yaw } = input.command();
    // Someone watching flies a camera of their own and sends nothing.
    const active = input.playing && !round.watching;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const controls = {
      type: 'input' as const,
      x: active ? Math.round((-sin * forward + cos * right) * 100) / 100 : 0,
      z: active ? Math.round((-cos * forward - sin * right) * 100) / 100 : 0,
      run: active && run,
      face: round.role === 'hunter' ? Math.round(yaw * 100) / 100 : undefined,
    };
    const text = JSON.stringify(controls);
    const due = (text !== sent && now - sentAt >= 30) || now - sentAt >= 150;
    if (!use && !due) return;
    connection.send({ ...controls, use });
    use = undefined;
    sent = text;
    sentAt = now;
  };

  let last = performance.now();
  view.renderer.setAnimationLoop((now: number) => {
    const dt = Math.min(Math.max(now - last, 0) / 1000, 0.25);
    last = now;
    // Offered once, and only while someone is actually playing.
    if (round && input.playing && !graphics.low && struggling(dt)) {
      hud.toast(
        isTouch ? 'Running slowly? Open the menu and turn on Low graphics.' : 'Running slowly? Press Esc and turn on Low graphics.',
        'warn',
      );
    }
    sendInput(now);

    const poses: Pose[] | null = round?.timeline.advance(dt) ?? null;
    const mine = round && poses ? poses[round.you] : undefined;
    if (round && mine && !round.aimed) {
      input.yaw = mine.heading;
      input.pitch = round.role === 'deer' ? -0.25 : 0;
      round.aimed = true;
    }

    const caught = (round?.state?.deer?.caught || round?.state?.hunter?.down) ?? false;
    if (round && mine && caught) {
      // Start above and behind where you fell.
      if (!round.watching) {
        round.watching = { x: mine.x + Math.sin(input.yaw) * 6, y: 5, z: mine.z + Math.cos(input.yaw) * 6 };
        // Look down at where you fell.
        input.pitch = -0.5;
      }
      fly(round.watching, dt);
    }
    const watching = round?.watching;
    const deer = round?.role === 'deer' && !watching ? mine : undefined;
    view.draw({
      time: now / 1000,
      dt,
      poses,
      yaw: input.yaw,
      pitch: input.pitch,
      mushrooms: round?.mushrooms ?? [],
      // Only deer players get a marker over each mushroom.
      mark: round?.role === 'deer',
      watching,
      dark: (round?.state?.chase ?? 0) > 0,
    });

    const state = round?.state;
    const hunter = state?.hunter;
    const heardAt = watching ?? mine;
    if (round && state && poses && heardAt) {
      ear = { x: heardAt.x, z: heardAt.z, yaw: input.yaw };
      sound.play(
        director.frame(
          {
            time: state.time,
            left: state.left,
            headStart: state.headStart,
            armed: state.armed ?? false,
            chase: state.chase,
            poses,
            looks: round.looks,
            you: round.you,
            role: round.role,
            watching: watching !== undefined,
            crossbow: hunter,
            meals: round.meals,
            listener: ear,
            headphones: sound.settings.headphones,
          },
          dt,
        ),
      );
      sound.ambience(ear, dt);
    } else {
      sound.ambience(null, dt);
    }
    $('crosshair').hidden = round?.role !== 'hunter' || !input.playing;
    $('crosshair').classList.toggle(
      'waiting',
      !hunter || state!.headStart > 0 || state!.chase > 0 || hunter.reload > 0 || hunter.bolts === 0,
    );
    // How much of the pause between shots has passed, while there is one.
    const reloaded = hunter && hunter.reload > 0 ? 1 - hunter.reload / RELOAD : undefined;
    $('crosshair').classList.toggle('reloading', reloaded !== undefined);
    if (reloaded !== undefined) $('crosshair').style.setProperty('--reload', reloaded.toFixed(2));
    touch?.update({
      reloaded,
      playing: input.playing,
      role: round?.role ?? null,
      watching: round?.watching !== undefined,
      hint: hot,
      ready: !!hunter && state!.headStart <= 0 && state!.chase <= 0 && hunter.reload <= 0 && hunter.bolts > 0,
    });
    if (!state || !mine) {
      $('prompt').hidden = true;
      hot = undefined;
      return;
    }

    // How far through grazing, drinking or another activity your deer is.
    let progress: number | undefined;
    if (!deer?.activity) round!.fed = false;
    // A mushroom is eaten as soon as the deer lowers its head, so the rest of the graze needs no bar.
    if (deer?.activity && deer.activity !== 'headbutt' && deer.activity !== 'look' && !round!.fed) {
      const spent = DURATION[deer.activity] - (state.deer?.activityLeft ?? 0);
      progress = spent / DURATION[deer.activity];
    }
    hud.update({
      timeLeft: state.left,
      armed: state.armed,
      chase: state.chase,
      crossbow: hunter?.bolts,
      hunger: deer ? (state.deer?.hunger ?? DEFAULT_HUNGER) : undefined,
      progress,
    });
    const hint =
      watching || !poses
        ? null
        : promptFor({
            headStart: state.headStart,
            chase: state.chase,
            deer: deer && { x: deer.x, z: deer.z, busy: deer.activity !== null },
            mushrooms: round!.mushrooms,
            hunters: poses.filter((pose, i) => round!.looks[i] === 'hunter' && !pose.down),
          });
    $('prompt').hidden = !hint;
    hot = hint?.key === 'E' ? 'use' : hint?.key === 'F' ? 'headbutt' : undefined;
    if (hint) {
      write('prompt-key', isTouch ? (TOUCH_KEY[hint.key ?? ''] ?? '') : (hint.key ?? ''));
      write('prompt-text', hint.text);
      write('prompt-note', hint.note ?? '');
    }
  });

  /** Changes text only when it differs, so screen readers are not repeated to. */
  function write(id: string, text: string): void {
    if ($(id).textContent !== text) $(id).textContent = text;
  }

  /** Moves a watcher's camera, in the direction they are looking. */
  function fly(camera: { x: number; y: number; z: number }, dt: number): void {
    if (!input.playing) return;
    const { forward, right, run } = input.command();
    const up = Number(input.holding('Space')) - Number(input.holding('KeyC'));
    const step = (run ? 18 : 8) * dt;
    camera.x += (-Math.sin(input.yaw) * forward + Math.cos(input.yaw) * right) * step;
    camera.z += (-Math.cos(input.yaw) * forward - Math.sin(input.yaw) * right) * step;
    camera.y = Math.max(1, Math.min(camera.y + up * step, 22));
    const out = Math.hypot(camera.x, camera.z);
    if (out > PLAY_RADIUS) {
      camera.x *= PLAY_RADIUS / out;
      camera.z *= PLAY_RADIUS / out;
    }
  }

  // Lets automated checks inspect the game during development.
  if (import.meta.env.DEV) {
    Object.assign(window, {
      forest: {
        input,
        sound,
        view,
        get round() {
          return round;
        },
      },
    });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  $('loading').textContent = 'Could not start. Check that hardware graphics (WebGL) is on.';
});
