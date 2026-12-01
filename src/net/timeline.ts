// Updates arrive 20 times a second and unevenly. Drawing slightly in the past and
// blending between two updates keeps movement smooth.
import { turnBetween } from '../forest/mover';
import { ACTIVITIES, DOWN, type ActorState } from './protocol';
import type { Activity } from '../forest/layout';

/** How far behind the newest update the picture is drawn, in seconds. */
export const DELAY = 0.1;

export interface Pose {
  x: number;
  z: number;
  heading: number;
  speed: number;
  activity: Activity | null;
  down: boolean;
}

interface Snapshot {
  time: number;
  actors: ActorState[];
}

export class Timeline {
  private snapshots: Snapshot[] = [];
  private clock: number | null = null;

  /** The round time currently being drawn. */
  get time(): number {
    return this.clock ?? 0;
  }

  push(time: number, actors: ActorState[]): void {
    this.snapshots.push({ time, actors });
    if (this.snapshots.length > 30) this.snapshots.shift();
  }

  /** Moves the drawing clock forward and returns every character's pose, or null before the first update. */
  advance(dt: number): Pose[] | null {
    const newest = this.snapshots.at(-1);
    if (!newest) return null;

    const target = newest.time - DELAY;
    if (this.clock === null || Math.abs(target - this.clock) > 0.5) this.clock = target;
    else {
      this.clock += dt;
      // Drift gently towards the target to absorb uneven arrival.
      this.clock += (target - this.clock) * Math.min(dt * 2, 1);
      this.clock = Math.min(this.clock, newest.time);
    }

    while (this.snapshots.length > 2 && this.snapshots[1].time <= this.clock) this.snapshots.shift();
    const from = this.snapshots[0];
    const to = this.snapshots[1] ?? from;
    const span = to.time - from.time;
    const blend = span > 0 ? Math.max(0, Math.min((this.clock - from.time) / span, 1)) : 1;

    return to.actors.map((b, i) => {
      const a = from.actors[i] ?? b;
      return {
        x: a[0] + (b[0] - a[0]) * blend,
        z: a[1] + (b[1] - a[1]) * blend,
        heading: a[2] + turnBetween(a[2], b[2]) * blend,
        speed: a[3] + (b[3] - a[3]) * blend,
        activity: ACTIVITIES[blend < 0.5 ? a[4] : b[4]] ?? null,
        down: (blend < 0.5 ? a[4] : b[4]) === DOWN,
      };
    });
  }
}
