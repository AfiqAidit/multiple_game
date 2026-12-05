// Sounds for the big screen, made by the browser itself, so there are no files to
// load or license. Phones stay quiet: fourteen at once would only be noise.
const KEY = 'rush-sound';

let audio: AudioContext | null = null;
let on = localStorage.getItem(KEY) !== 'off';

export const soundOn = () => on;

export function toggleSound(): boolean {
  on = !on;
  localStorage.setItem(KEY, on ? 'on' : 'off');
  return on;
}

/** Browsers only allow sound after a click or key press. */
export function unlockSound(): void {
  audio ??= new AudioContext();
  void audio.resume();
}

function note(from: number, at: number, length: number, type: OscillatorType = 'triangle', loud = 0.18, to = from): void {
  if (!on || !audio || audio.state !== 'running') return;
  const start = audio.currentTime + at;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.type = type;
  tone.frequency.setValueAtTime(from, start);
  tone.frequency.exponentialRampToValueAtTime(to, start + length);
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(loud, start + 0.012);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
  tone.connect(volume).connect(audio.destination);
  tone.start(start);
  tone.stop(start + length + 0.02);
}

/** A little variety, so a repeated sound does not grate. */
const about = (value: number) => value * (0.92 + Math.random() * 0.16);

export const sounds = {
  join: () => note(about(440), 0, 0.16, 'triangle', 0.2, 900),
  cheer: () => {
    const base = about(700);
    note(base, 0, 0.08, 'square', 0.07, base * 1.6);
  },
  tick: () => note(620, 0, 0.14, 'square', 0.1),
  go: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.05, 0.4)),
  roundEnd: () => [392, 523, 659, 784].forEach((f, i) => note(f, i * 0.11, 0.28)),
  fanfare: () =>
    [
      [523, 0],
      [523, 0.15],
      [523, 0.3],
      [659, 0.45],
      [784, 0.68],
      [1047, 0.9],
    ].forEach(([f, at], i) => note(f, at, i === 5 ? 0.9 : 0.22, 'sawtooth', 0.09)),
};
