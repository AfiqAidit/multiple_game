// Which job each finger on the screen has. Kept free of the page so it can be tested.
//
// A finger keeps its job until it lifts, however it moves. Fingers are told apart by an
// id, so a stick, a looking thumb and a button can all be held at the same time.

export type Job = 'stick' | 'look' | 'button' | 'ignored';

export interface Finger {
  job: Job;
  /** Whether dragging this finger turns the view. A button such as Fire can do both. */
  turns: boolean;
}

/** The mouse is given an id below zero, and is never dropped for being missing from a touch list. */
export const MOUSE = -1;

export class Fingers {
  private readonly all = new Map<number, Finger>();

  /**
   * Gives a finger that has just landed its job. A finger on the left half is the stick if
   * that is free. Any other finger turns the view if no other finger is doing so. A button
   * keeps its own job, and may also turn the view when it asks to.
   */
  land(id: number, side: 'left' | 'right', button: { turns: boolean } | null): Finger {
    const known = this.all.get(id);
    if (known) return known;
    const turner = this.turner() !== undefined;
    let finger: Finger;
    if (button) finger = { job: 'button', turns: button.turns && !turner };
    else if (side === 'left' && !this.has('stick')) finger = { job: 'stick', turns: false };
    else if (!turner) finger = { job: 'look', turns: true };
    else finger = { job: 'ignored', turns: false };
    this.all.set(id, finger);
    return finger;
  }

  get(id: number): Finger | undefined {
    return this.all.get(id);
  }

  /** Takes a finger away. Returns what it was doing, or nothing if it was not known. */
  lift(id: number): Finger | undefined {
    const finger = this.all.get(id);
    this.all.delete(id);
    return finger;
  }

  /**
   * Drops every touch that is no longer on the screen, which is how a finger whose end was
   * never reported (a system gesture, a notification) is kept from holding the controls.
   */
  keepOnly(present: Iterable<number>): { id: number; finger: Finger }[] {
    const here = new Set(present);
    const dropped: { id: number; finger: Finger }[] = [];
    for (const [id, finger] of this.all) {
      if (id >= 0 && !here.has(id)) dropped.push({ id, finger });
    }
    for (const { id } of dropped) this.all.delete(id);
    return dropped;
  }

  /** Lets go of every finger and says what each was doing. */
  clear(): { id: number; finger: Finger }[] {
    const all = [...this.all].map(([id, finger]) => ({ id, finger }));
    this.all.clear();
    return all;
  }

  private has(job: Job): boolean {
    return [...this.all.values()].some((f) => f.job === job);
  }

  private turner(): number | undefined {
    for (const [id, finger] of this.all) if (finger.turns) return id;
    return undefined;
  }
}
