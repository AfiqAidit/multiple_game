// The practice hunter's escape from a charging deer.
import { steer } from './brain';
import { PLAY_RADIUS, type Forest } from './layout';
import { STAND, type Intent, type Mover } from './mover';

/** The practice hunter notices a deer within this distance, in metres. */
export const NOTICE = 10;

export function flee(forest: Forest, hunter: Mover, deer: { x: number; z: number }[]): Intent {
  let nearest: { x: number; z: number } | undefined;
  let distance = NOTICE;
  for (const other of deer) {
    const gap = Math.hypot(other.x - hunter.x, other.z - hunter.z);
    if (gap < distance) {
      nearest = other;
      distance = gap;
    }
  }
  if (!nearest) return STAND;

  let x = (hunter.x - nearest.x) / (distance || 1);
  let z = (hunter.z - nearest.z) / (distance || 1);
  // Near the edge of the forest, bend back round instead of being pinned to it.
  const out = Math.hypot(hunter.x, hunter.z);
  const crowding = Math.max(0, (out - (PLAY_RADIUS - 12)) / 8);
  x -= (hunter.x / (out || 1)) * crowding * 1.6;
  z -= (hunter.z / (out || 1)) * crowding * 1.6;
  const length = Math.hypot(x, z) || 1;
  const goal = { x: hunter.x + (x / length) * 5, z: hunter.z + (z / length) * 5 };
  return { ...steer(hunter, goal, forest), run: true };
}
