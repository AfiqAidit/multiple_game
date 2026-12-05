/** What the movement keys and view are asking for. */
export interface Command {
  /** -1 (back) to 1 (forward). */
  forward: number;
  /** -1 (left) to 1 (right). */
  right: number;
  /** View direction in radians. 0 looks towards -Z. */
  yaw: number;
  run: boolean;
}

const SENSITIVITY = 0.0022;
const MAX_PITCH = Math.PI / 2 - 0.02;

export class Input {
  yaw = 0;
  pitch = -0.15;
  playing = false;
  /** What the on-screen stick is asking for. Keys are used when they ask for more. */
  readonly analog = { forward: 0, right: 0, run: false };

  private readonly held = new Set<string>();

  constructor(
    private readonly surface: HTMLElement,
    onKey: (code: string) => void,
    private readonly onPlayingChange: (playing: boolean) => void,
    /** On a touch screen the view is turned by the on-screen controls, and the mouse is never captured. */
    private readonly touch = false,
  ) {
    addEventListener('keydown', (event) => {
      if (event.code === 'Escape') return this.setPlaying(false);
      // Leave browser shortcuts alone.
      if (!this.playing || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      if (event.repeat) return;
      this.held.add(event.code);
      onKey(event.code);
    });
    addEventListener('keyup', (event) => this.held.delete(event.code));
    addEventListener('blur', () => this.held.clear());

    addEventListener('mousemove', (event) => {
      const dragging = event.buttons !== 0;
      if (this.touch || !this.playing || (!this.locked && !dragging)) return;
      this.turn(-event.movementX * SENSITIVITY, -event.movementY * SENSITIVITY);
    });
    surface.addEventListener('mousedown', () => {
      if (this.playing && !this.locked && !this.touch) this.lock();
    });
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked) this.setPlaying(false);
    });
  }

  start(): void {
    this.setPlaying(true);
    if (!this.touch) this.lock();
  }

  /** Turns the view by the given radians. Positive pitch looks up. */
  turn(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch + pitch));
  }

  /** Holds a key down or lets it go, for the on-screen buttons. */
  hold(code: string, down: boolean): void {
    if (down && this.playing) this.held.add(code);
    else this.held.delete(code);
  }

  /** Pauses and releases the mouse, as when a round ends. */
  stop(): void {
    this.setPlaying(false);
  }

  /** Whether a key is being held down. */
  holding(code: string): boolean {
    return this.held.has(code);
  }

  /** What is being asked for right now. */
  command(): Command {
    const axis = (positive: string[], negative: string[]) =>
      Number(positive.some((k) => this.held.has(k))) - Number(negative.some((k) => this.held.has(k)));
    return {
      forward: axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) || this.analog.forward,
      right: axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) || this.analog.right,
      yaw: this.yaw,
      run: this.held.has('ShiftLeft') || this.held.has('ShiftRight') || this.analog.run,
    };
  }

  /** Whether the mouse is captured, so that a click is part of the game. */
  get locked(): boolean {
    return document.pointerLockElement === this.surface;
  }

  private lock(): void {
    // Some browsers refuse (for example right after Esc). Dragging still turns the view.
    Promise.resolve(this.surface.requestPointerLock()).catch(() => {});
  }

  private setPlaying(playing: boolean): void {
    if (this.playing === playing) return;
    this.playing = playing;
    this.held.clear();
    Object.assign(this.analog, { forward: 0, right: 0, run: false });
    if (!playing && this.locked) document.exitPointerLock();
    this.onPlayingChange(playing);
  }
}
