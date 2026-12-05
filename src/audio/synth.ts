// Every sound is generated in code, so the game ships no audio files.
import type { Sound } from './director';

export type Voice = Sound | 'chirp' | 'drip';

const buffers = new WeakMap<BaseAudioContext, AudioBuffer>();
const rumbles = new WeakMap<BaseAudioContext, AudioBuffer>();

/**
 * Six seconds of soft, deep noise for wind and water. It has far less hiss than
 * white noise, and its end is blended into its start so the loop has no click.
 */
export function smoothNoise(context: BaseAudioContext): AudioBuffer {
  let buffer = rumbles.get(context);
  if (!buffer) {
    const length = context.sampleRate * 6;
    const blend = context.sampleRate / 2;
    const raw = new Float32Array(length + blend);
    let value = 0;
    for (let i = 0; i < raw.length; i++) {
      // Each sample drifts from the last, and is pulled gently back to centre.
      value = (value + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      raw[i] = value * 3.2;
    }
    buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    data.set(raw.subarray(0, length));
    for (let i = 0; i < blend; i++) {
      const mix = i / blend;
      data[i] = raw[i] * mix + raw[length + i] * (1 - mix);
    }
    rumbles.set(context, buffer);
  }
  return buffer;
}

/** Two seconds of hiss, the raw material for rustles, thuds and wind. */
export function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  let buffer = buffers.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    buffers.set(context, buffer);
  }
  return buffer;
}

interface Envelope {
  /** Seconds after the sound begins. */
  at?: number;
  length: number;
  level: number;
  attack?: number;
}

/** A gain that rises quickly and fades away, connected to the output. */
function envelope(context: BaseAudioContext, out: AudioNode, start: number, shape: Envelope): GainNode {
  const gain = context.createGain();
  const attack = shape.attack ?? 0.005;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(shape.level, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.001, start + shape.length);
  gain.connect(out);
  return gain;
}

/**
 * Plays one sound. `when` is a time on the context's clock, and `variation`
 * (around 1) changes the pitch a little so repeats do not sound mechanical.
 */
export function synthesise(context: BaseAudioContext, out: AudioNode, voice: Voice, when: number, variation = 1): void {
  const tone = (
    type: OscillatorType,
    from: number,
    shape: Envelope & { to?: number; muffle?: number },
  ) => {
    const start = when + (shape.at ?? 0);
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from * variation, start);
    if (shape.to) oscillator.frequency.exponentialRampToValueAtTime(shape.to * variation, start + shape.length);
    let target: AudioNode = envelope(context, out, start, shape);
    if (shape.muffle) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = shape.muffle;
      filter.connect(target);
      target = filter;
    }
    oscillator.connect(target);
    oscillator.start(start);
    oscillator.stop(start + shape.length + 0.02);
  };

  const noise = (type: BiquadFilterType, frequency: number, shape: Envelope & { q?: number }) => {
    const start = when + (shape.at ?? 0);
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(context);
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency * variation;
    filter.Q.value = shape.q ?? 0.7;
    source.connect(filter).connect(envelope(context, out, start, shape));
    source.start(start, Math.random() * 1.2, shape.length + 0.02);
  };

  /** A hunting horn note. */
  const horn = (frequency: number, at: number, length: number) => {
    tone('sawtooth', frequency, { at, length, level: 0.22, attack: 0.05, muffle: 1100 });
    tone('sawtooth', frequency * 1.006, { at, length, level: 0.18, attack: 0.07, muffle: 900 });
  };

  const notes = (frequencies: number[], gap: number, length: number, level: number) =>
    frequencies.forEach((f, i) => tone('triangle', f, { at: i * gap, length, level, attack: 0.01 }));

  switch (voice) {
    case 'step':
      noise('lowpass', 480, { length: 0.09, level: 0.8, attack: 0.012 });
      break;
    case 'gallop':
      noise('lowpass', 550, { length: 0.09, level: 0.6 });
      tone('sine', 110, { to: 55, length: 0.1, level: 0.4 });
      break;
    case 'boot':
      tone('sine', 90, { to: 45, length: 0.13, level: 0.55 });
      noise('bandpass', 1900, { at: 0.015, length: 0.08, level: 0.22 });
      break;
    case 'munch':
      noise('bandpass', 1300, { length: 0.09, level: 0.9, q: 1.4 });
      noise('bandpass', 900, { at: 0.11, length: 0.07, level: 0.6, q: 1.4 });
      break;
    case 'lap':
      tone('sine', 420, { to: 950, length: 0.08, level: 0.3 });
      noise('bandpass', 2200, { length: 0.05, level: 0.15, q: 2 });
      break;
    case 'knock':
      tone('triangle', 330, { to: 170, length: 0.08, level: 0.5 });
      noise('bandpass', 1000, { length: 0.05, level: 0.35, q: 2 });
      break;
    case 'thud':
      tone('sine', 130, { to: 40, length: 0.4, level: 0.8 });
      noise('lowpass', 380, { length: 0.3, level: 0.6 });
      break;
    case 'shot':
      noise('highpass', 1500, { length: 0.07, level: 0.45 });
      tone('triangle', 230, { to: 85, length: 0.28, level: 0.6 });
      tone('sawtooth', 115, { to: 70, length: 0.18, level: 0.2, muffle: 700 });
      break;
    case 'miss':
      noise('bandpass', 1700, { length: 0.1, level: 0.55, q: 2.5 });
      tone('triangle', 520, { to: 260, length: 0.06, level: 0.25 });
      break;
    case 'reloaded':
      noise('highpass', 2600, { length: 0.035, level: 0.4 });
      noise('highpass', 2000, { at: 0.1, length: 0.05, level: 0.5 });
      break;
    case 'caught':
      notes([440, 349, 262], 0.13, 0.42, 0.35);
      tone('sine', 98, { at: 0.26, length: 0.6, level: 0.4 });
      break;
    case 'ouch':
      // A short, surprised "ow": a voice-like note that drops, with a dull knock under it.
      tone('sawtooth', 520, { to: 300, length: 0.2, level: 0.22, attack: 0.02, muffle: 1500 });
      tone('sawtooth', 390, { at: 0.14, to: 210, length: 0.28, level: 0.22, attack: 0.02, muffle: 1100 });
      tone('sine', 120, { to: 70, length: 0.12, level: 0.4 });
      break;
    case 'ordinary':
      tone('square', 196, { to: 175, length: 0.22, level: 0.14, muffle: 900 });
      tone('square', 147, { at: 0.24, to: 123, length: 0.4, level: 0.14, muffle: 800 });
      break;
    case 'start':
      horn(196, 0, 0.45);
      horn(294, 0.4, 0.9);
      break;
    case 'open':
      horn(330, 0, 0.28);
      horn(330, 0.32, 0.28);
      horn(440, 0.64, 0.7);
      break;
    case 'tick':
      tone('square', 1050, { length: 0.06, level: 0.16, muffle: 3000 });
      break;
    case 'meal':
      // A crunch, then a rising note to say the bar has filled.
      noise('bandpass', 1300, { length: 0.08, level: 0.7, q: 1.4 });
      noise('bandpass', 900, { at: 0.1, length: 0.07, level: 0.5, q: 1.4 });
      notes([523, 784], 0.1, 0.3, 0.28);
      break;
    case 'crunch':
      // The mushroom's crunch, with a bright little note on top that carries
      // through the trees and echoes once.
      noise('bandpass', 1300, { length: 0.08, level: 0.6, q: 1.4 });
      noise('bandpass', 900, { at: 0.1, length: 0.07, level: 0.45, q: 1.4 });
      tone('sine', 1319, { at: 0.04, to: 1760, length: 0.35, level: 0.3, attack: 0.01 });
      tone('sine', 1319, { at: 0.26, to: 1760, length: 0.3, level: 0.12, attack: 0.01 });
      break;
    case 'win':
      notes([392, 494, 587, 784], 0.14, 0.55, 0.32);
      break;
    case 'lose':
      notes([392, 311, 262, 196], 0.19, 0.6, 0.3);
      break;
    case 'drip':
      tone('sine', 620, { to: 1050, length: 0.12, level: 0.25, attack: 0.02 });
      break;
    case 'chirp':
      for (let i = 0; i < 3; i++) {
        tone('sine', 2600 + i * 180, { at: i * 0.11, to: 3600 - i * 120, length: 0.08, level: 0.22, attack: 0.012 });
      }
      break;
  }
}
