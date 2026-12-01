// Owns the browser's audio output: volume, the sounds asked for, and the forest
// background.
import { POND, PLAY_RADIUS } from '../forest/layout';
import { place, type Cue, type Listener } from './director';
import { smoothNoise, synthesise } from './synth';

export interface Settings {
  on: boolean;
  /** From 0 to 1. */
  volume: number;
  headphones: boolean;
}

interface Output {
  context: AudioContext;
  master: GainNode;
  wind: GainNode;
  water: GainNode;
}

/**
 * A soft rush shaped by a filter, looping for as long as the page is open. The
 * filter slowly opens and closes, by `sway` hertz `rate` times a second.
 */
function loop(context: AudioContext, out: AudioNode, frequency: number, sway: number, rate: number): GainNode {
  const source = context.createBufferSource();
  source.buffer = smoothNoise(context);
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = frequency;
  const wave = context.createOscillator();
  wave.frequency.value = rate;
  const depth = context.createGain();
  depth.gain.value = sway;
  wave.connect(depth).connect(filter.frequency);
  const gain = context.createGain();
  gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(out);
  // Start the two loops at different points so they do not sound alike.
  source.start(0, Math.random() * 5);
  wave.start();
  return gain;
}

export function createAudio(settings: Settings) {
  let output: Output | null = null;
  let nextBird = 2;
  let nextDrip = 1;

  const level = () => (settings.on ? settings.volume : 0);

  const build = (): Output | null => {
    // Without audio support the game simply stays silent.
    if (typeof AudioContext === 'undefined') return null;
    const context = new AudioContext();
    // Keeps many sounds at once from distorting.
    const limiter = context.createDynamicsCompressor();
    limiter.connect(context.destination);
    const master = context.createGain();
    master.gain.value = level();
    master.connect(limiter);
    return {
      context,
      master,
      wind: loop(context, master, 380, 110, 0.07),
      water: loop(context, master, 650, 220, 0.31),
    };
  };

  const emit = (out: Output, voice: Parameters<typeof synthesise>[2], gain: number, pan: number, delay = 0) => {
    const { context, master } = out;
    const volume = context.createGain();
    volume.gain.value = gain;
    const side = context.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(pan, 1));
    volume.connect(side).connect(master);
    synthesise(context, volume, voice, context.currentTime + delay, 0.93 + Math.random() * 0.14);
    // Long enough for the longest sound, then free the nodes.
    setTimeout(() => side.disconnect(), (delay + 2.5) * 1000);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void output?.context.suspend();
    else void output?.context.resume();
  });

  return {
    settings,

    /** Browsers allow sound only after a click or key press. Call this on one. */
    unlock(): void {
      output ??= build();
      if (output?.context.state === 'suspended') void output.context.resume();
    },

    /** Applies a change of volume or mute. */
    apply(): void {
      output?.master.gain.setTargetAtTime(level(), output.context.currentTime, 0.05);
    },

    play(cues: Cue[]): void {
      // Sounds asked for while audio is blocked are dropped, not saved up.
      if (!output || output.context.state !== 'running' || !settings.on) return;
      for (const cue of cues) if (cue.gain > 0.01) emit(output, cue.sound, cue.gain, cue.pan);
    },

    /** Wind, birds and water around the listener. Pass null outside a round. */
    ambience(listener: Listener | null, dt: number): void {
      if (!output || output.context.state !== 'running') return;
      const now = output.context.currentTime;
      const pond = listener && place(listener, POND.x, POND.z, PLAY_RADIUS * 0.7);
      output.wind.gain.setTargetAtTime(listener ? 0.07 : 0, now, 0.4);
      output.water.gain.setTargetAtTime(pond ? pond.gain * 0.12 : 0, now, 0.4);

      if (!listener || !settings.on) return;
      // Now and then a drop plinks into the pond.
      nextDrip -= dt;
      if (pond && nextDrip <= 0) {
        nextDrip = 0.8 + Math.random() * 2.5;
        emit(output, 'drip', pond.gain * 0.18, pond.pan);
      }
      nextBird -= dt;
      if (nextBird > 0) return;
      nextBird = 2.5 + Math.random() * 6;
      emit(output, 'chirp', 0.08 + Math.random() * 0.12, Math.random() * 2 - 1);
    },
  };
}

export type Audio = ReturnType<typeof createAudio>;
