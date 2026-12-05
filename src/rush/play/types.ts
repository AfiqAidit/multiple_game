// A mini-game as shown on a phone. It draws itself into `root` and records what the
// player does. The controller sends that record to the room, which scores it again.
export interface Round {
  /** Stops all timers and ignores further taps. */
  stop(): void;
  /** Everything the player did so far, in the shape the game's `score` expects. */
  input(): unknown;
}

/** `done` is called if the player finishes before the time is up. `team` is the player's own. */
export type Start<P> = (root: HTMLElement, puzzle: P, done: () => void, team?: number) => Round;

/** Waits, but gives up quietly once the round has been stopped. */
export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
