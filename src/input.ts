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

  private readonly held = new Set<string>();

  constructor(
    private readonly surface: HTMLElement,
    onKey: (code: string) => void,
    private readonly onPlayingChange: (playing: boolean) => void,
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
      if (!this.playing || (!this.locked && !dragging)) return;
      this.yaw -= event.movementX * SENSITIVITY;
      this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - event.movementY * SENSITIVITY));
    });
    surface.addEventListener('mousedown', () => {
      if (this.playing && !this.locked) this.lock();
    });
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked) this.setPlaying(false);
    });
  }

  start(): void {
    this.setPlaying(true);
    this.lock();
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
      forward: axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']),
      right: axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']),
      yaw: this.yaw,
      run: this.held.has('ShiftLeft') || this.held.has('ShiftRight'),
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
    if (!playing && this.locked) document.exitPointerLock();
    this.onPlayingChange(playing);
  }
}
