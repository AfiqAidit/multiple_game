import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { GameWorld } from '../sim/world';

const DISTANCE = 3.8;
/** How far above the eyes the third-person camera sits, so the crosshair clears the head. */
const RAISE = 0.5;
const RADIUS = 0.2;

export type View = 'first' | 'third';

/** Moves a point along a direction, stopping short of walls and floors. */
function sweep(world: GameWorld, point: THREE.Vector3, direction: THREE.Vector3, distance: number): void {
  const hit = world.physics.castShape(
    point,
    { x: 0, y: 0, z: 0, w: 1 },
    direction,
    new RAPIER.Ball(RADIUS),
    0,
    distance,
    true,
    RAPIER.QueryFilterFlags.ONLY_FIXED,
  );
  point.addScaledVector(direction, hit ? hit.time_of_impact : distance);
}

export function placeCamera(
  camera: THREE.PerspectiveCamera,
  world: GameWorld,
  view: View,
  eye: THREE.Vector3,
  yaw: number,
  pitch: number,
): void {
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  camera.position.copy(eye);
  if (view === 'first') return;

  sweep(world, camera.position, new THREE.Vector3(0, 1, 0), RAISE);
  sweep(world, camera.position, new THREE.Vector3(0, 0, 1).applyEuler(camera.rotation), DISTANCE);
}
