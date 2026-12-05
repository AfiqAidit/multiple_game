// The one short hint at the bottom left. It appears only when there is something
// to do right here, or something that is about to change. Everything else is in
// "How to play".
import { mushroomNear, type Point } from './hunger';

/** How close to a hunter the headbutt hint appears, in metres. */
export const HEADBUTT_HINT = 2.4;

export interface Prompt {
  key?: string;
  text: string;
  note?: string;
}

export interface Situation {
  /** Seconds until hunters may shoot. */
  headStart: number;
  /** Seconds left in the final chase, or 0 before it. */
  chase: number;
  /** Your deer, while it is still in the round. Absent for hunters. */
  deer?: { x: number; z: number; busy: boolean };
  /** The mushrooms growing now. */
  mushrooms: Point[];
  /** Hunters still standing. */
  hunters: { x: number; z: number }[];
}

export function promptFor({ headStart, chase, deer, mushrooms, hunters }: Situation): Prompt | null {
  if (deer && chase > 0) {
    const near = hunters.some((h) => Math.hypot(h.x - deer.x, h.z - deer.z) < HEADBUTT_HINT);
    return near ? { key: 'F', text: 'Headbutt' } : null;
  }
  if (deer) {
    // The progress bar covers an activity that is already under way.
    if (deer.busy) return null;
    if (mushroomNear(mushrooms, deer) >= 0) return { key: 'E', text: 'Eat mushroom' };
  }
  const wait = Math.ceil(headStart);
  return wait > 0 ? { text: `Shooting opens in ${wait} s` } : null;
}
