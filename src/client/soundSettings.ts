// The sound choices in the menu, remembered on this computer.
import { createAudio, type Audio, type Settings } from '../audio/engine';

const KEY = 'antler-sound';
const DEFAULTS: Settings = { on: true, volume: 0.7, headphones: false };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function saved(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      on: value.on !== false,
      volume: typeof value.volume === 'number' ? Math.max(0, Math.min(value.volume, 1)) : DEFAULTS.volume,
      headphones: value.headphones === true,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function createSound(): Audio & { toggle(): boolean } {
  const settings = saved();
  const audio = createAudio(settings);
  const on = $<HTMLInputElement>('sound-on');
  const volume = $<HTMLInputElement>('volume');
  const headphones = $<HTMLInputElement>('headphones');

  const show = () => {
    on.checked = settings.on;
    volume.value = String(Math.round(settings.volume * 100));
    headphones.checked = settings.headphones;
  };
  const changed = () => {
    audio.apply();
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // The choice then lasts only until the page is closed.
    }
  };

  on.addEventListener('change', () => {
    settings.on = on.checked;
    changed();
    on.blur();
  });
  volume.addEventListener('input', () => {
    settings.volume = Number(volume.value) / 100;
    changed();
  });
  volume.addEventListener('change', () => {
    volume.blur();
    // A sample, so the new volume can be heard.
    audio.play([{ sound: 'mission', gain: 0.7, pan: 0 }]);
  });
  headphones.addEventListener('change', () => {
    settings.headphones = headphones.checked;
    changed();
    headphones.blur();
  });
  for (const gesture of ['pointerdown', 'keydown']) {
    addEventListener(gesture, () => audio.unlock(), { capture: true });
  }
  show();

  return Object.assign(audio, {
    /** Turns sound on or off, and returns whether it is now on. */
    toggle(): boolean {
      settings.on = !settings.on;
      show();
      changed();
      return settings.on;
    },
  });
}
