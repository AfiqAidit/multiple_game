// Decides which sounds to play from what is happening in the round. No audio code
// here, so the rules can be tested.
//
// On a game day people sit near each other, and a laptop speaker can give a
// player away. So without headphones, nothing is played for your own deer: not
// its steps, not its eating and not the chime for your own mushroom.
import type { Look, Role } from '../forest/game';
import type { Activity } from '../forest/layout';
import type { EndReason, ServerMessage } from '../net/protocol';
import type { Pose } from '../net/timeline';

export type Sound =
  // The world.
  | 'step' | 'gallop' | 'boot' | 'munch' | 'lap' | 'knock' | 'thud'
  // Shooting.
  | 'shot' | 'miss' | 'reloaded' | 'caught' | 'ordinary' | 'ouch'
  // The round.
  | 'start' | 'open' | 'tick' | 'meal' | 'crunch' | 'win' | 'lose';

export interface Cue {
  sound: Sound;
  /** Loudness from 0 to 1. */
  gain: number;
  /** -1 is fully left, 1 fully right. */
  pan: number;
}

export interface Listener {
  x: number;
  z: number;
  yaw: number;
}

export interface Scene {
  time: number;
  left: number;
  headStart: number;
  /** Whether any hunter can still shoot. */
  armed: boolean;
  /** Seconds left in the final chase, or 0 before it. */
  chase: number;
  poses: Pose[];
  looks: Look[];
  you: number;
  role: Role;
  /** True once you have been caught and are flying the camera. */
  watching: boolean;
  /** Your own crossbow, for hunters. */
  crossbow?: { bolts: number; reload: number };
  meals: number;
  listener: Listener;
  headphones: boolean;
}

/** How far each sound in the world carries, in metres. */
export const RANGE = { step: 12, gallop: 22, boot: 24, activity: 14 };
/** Only the nearest few animals are heard walking, so the herd does not become noise. */
export const HEARD = 3;
/**
 * Loudness of footsteps, and how sharply it drops with distance. Hoofbeats are
 * kept soft; a hunter's boots matter to deer, so they carry well.
 */
const FOOTFALL = { step: { level: 0.3, fade: 1.6 }, gallop: { level: 0.45, fade: 1.4 }, boot: { level: 0.75, fade: 1 } };

const ACTIVITY_SOUND: Partial<Record<Activity, { sound: Sound; first: number; every: number }>> = {
  graze: { sound: 'munch', first: 0.7, every: 0.75 },
  drink: { sound: 'lap', first: 0.7, every: 0.55 },
  rub: { sound: 'knock', first: 0.3, every: 0.42 },
  headbutt: { sound: 'knock', first: 0.35, every: Infinity },
};

/** Loudness and direction of something at a point, or null if too far to hear. */
export function place(listener: Listener, x: number, z: number, range: number): { gain: number; pan: number } | null {
  const dx = x - listener.x;
  const dz = z - listener.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= range) return null;
  const right = dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw);
  return {
    gain: (1 - distance / range) ** 1.5,
    // Sounds right beside you come from the middle.
    pan: (right / Math.max(distance, 2)) * 0.8,
  };
}

interface Tracked {
  stride: number;
  activity: Activity | null;
  until: number;
  down: boolean;
}

export function createDirector() {
  let actors: Tracked[] = [];
  let previous: Scene | null = null;

  return {
    /** Forget the last round. */
    reset(): void {
      actors = [];
      previous = null;
    },

    /** The sounds for one frame of a round. */
    frame(scene: Scene, dt: number): Cue[] {
      const cues: Cue[] = [];
      const everyone = (sound: Sound, gain: number) => cues.push({ sound, gain, pan: 0 });
      const before = previous;
      previous = scene;

      if (!before && scene.time < 3) everyone('start', 0.6);
      if (before) {
        if (before.headStart > 0 && scene.headStart <= 0 && scene.armed) everyone('open', 0.6);
        // The same horn announces that the tables have turned.
        if (before.chase <= 0 && scene.chase > 0) everyone('open', 0.7);
        // Ticks count down whichever clock decides the round.
        const [now, then] = scene.chase > 0 ? [scene.chase, before.chase] : [scene.left, before.left];
        if (now <= 10 && now > 0 && Math.ceil(now) < Math.ceil(then)) everyone('tick', 0.5);
        const reloaded = (before.crossbow?.reload ?? 0) > 0 && scene.crossbow?.reload === 0;
        if (reloaded && scene.crossbow!.bolts > 0) everyone('reloaded', 0.5);
        if (scene.headphones && scene.meals > before.meals) everyone('meal', 0.8);
      }

      const walkers: { index: number; distance: number }[] = [];
      scene.poses.forEach((pose, index) => {
        const known = actors[index];
        // Spread the first steps out so animals do not walk in time with each other.
        const tracked = (actors[index] ??= {
          stride: (index * 0.137) % 0.5,
          activity: null,
          until: 0,
          down: pose.down,
        });
        const own = index === scene.you && !scene.watching;
        const secret = own && scene.role === 'deer' && !scene.headphones;

        if (known && pose.down && !tracked.down) {
          const at = place(scene.listener, pose.x, pose.z, 60);
          if (at) cues.push({ sound: 'thud', ...at });
        }
        tracked.down = pose.down;
        if (pose.down) return;

        if (pose.activity !== tracked.activity) {
          tracked.activity = pose.activity;
          tracked.until = (pose.activity && ACTIVITY_SOUND[pose.activity]?.first) ?? 0;
        }
        const doing = pose.activity && ACTIVITY_SOUND[pose.activity];
        if (doing) {
          tracked.until -= dt;
          if (tracked.until <= 0) {
            tracked.until += doing.every;
            const at = place(scene.listener, pose.x, pose.z, RANGE.activity);
            if (at && !secret) cues.push({ sound: doing.sound, gain: at.gain * 0.7, pan: at.pan });
          }
        }

        if (pose.speed > 0.2 && !secret) {
          walkers.push({ index, distance: Math.hypot(pose.x - scene.listener.x, pose.z - scene.listener.z) });
        }
      });

      walkers.sort((a, b) => a.distance - b.distance);
      for (const { index } of walkers.slice(0, HEARD)) {
        const pose = scene.poses[index];
        const tracked = actors[index];
        const hunter = scene.looks[index] === 'hunter';
        const running = pose.speed > 3.4;
        tracked.stride += dt;
        const interval = hunter ? (running ? 0.32 : 0.48) : running ? 0.22 : 0.52;
        if (tracked.stride < interval) continue;
        tracked.stride %= interval;

        const sound = hunter ? 'boot' : running ? 'gallop' : 'step';
        const at = place(scene.listener, pose.x, pose.z, RANGE[sound]);
        if (!at) continue;
        const { level, fade } = FOOTFALL[sound];
        // Your own boots are quieter, so you can still hear others.
        const own = index === scene.you && !scene.watching;
        cues.push({ sound, gain: at.gain ** fade * level * (own && hunter ? 0.4 : 1), pan: at.pan });
      }
      return cues;
    },
  };
}

type Shot = Extract<ServerMessage, { type: 'shot' }>;

/** The sounds of a shot. Everyone hears it, wherever they are. */
export function shotCues(shot: Shot, listener: Listener, mine: boolean, detailed = true): Cue[] {
  const heard = (x: number, z: number) => place(listener, x, z, 90) ?? { gain: 0, pan: 0 };
  const from = heard(shot.from[0], shot.from[2]);
  const cues: Cue[] = [
    mine ? { sound: 'shot', gain: 0.9, pan: 0 } : { sound: 'shot', gain: Math.max(from.gain, 0.3), pan: from.pan },
  ];
  // A deer that is hit is heard falling instead.
  if (shot.outcome === 'miss') {
    const to = heard(shot.to[0], shot.to[2]);
    cues.push({ sound: 'miss', gain: Math.max(to.gain, 0.15), pan: to.pan });
  } else if (shot.outcome === 'friend') {
    // Everyone nearby hears the "ouch", from where the friend was hit.
    const to = heard(shot.to[0], shot.to[2]);
    cues.push({ sound: 'ouch', gain: Math.max(to.gain, 0.25), pan: to.pan });
  } else if (shot.outcome === 'caught') {
    cues.push({ sound: 'caught', gain: 0.6, pan: 0 });
  } else if (detailed) {
    // Only hunters and watchers are told that a shot was wasted.
    cues.push({ sound: 'ordinary', gain: 0.6, pan: 0 });
  }
  return cues;
}

/**
 * A mushroom eaten somewhere in the forest, which only hunters are told about.
 * It carries across the whole forest, and fades with distance but never to nothing.
 */
export function crunchCues(listener: Listener, x: number, z: number): Cue[] {
  const at = place(listener, x, z, 90) ?? { gain: 0, pan: 0 };
  return [{ sound: 'crunch', gain: Math.max(at.gain, 0.2), pan: at.pan }];
}

const DEER_WINS: EndReason[] = ['lasted', 'hunted-down', 'hunters-left'];

/** The sound at the end of a round, depending on which side you were on. */
export function endCues(reason: EndReason, role: Role): Cue[] {
  if (reason === 'abandoned') return [];
  const won = DEER_WINS.includes(reason) === (role === 'deer');
  return [{ sound: won ? 'win' : 'lose', gain: 0.7, pan: 0 }];
}
