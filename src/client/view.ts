// Everything drawn in 3D: the forest, the characters in a round and the camera.
import * as THREE from 'three';
import type { Look, Role } from '../forest/game';
import type { Forest, Obstacle } from '../forest/layout';
import { Figure } from '../forest/render/actors';
import { treeFade, type Assets } from '../forest/render/assets';
import { nameLabel } from '../forest/render/label';
import { createMarkers } from '../forest/render/markers';
import { createMushrooms } from '../forest/render/mushrooms';
import { buildWorld } from '../forest/render/scenery';
import type { Vector } from '../net/protocol';
import type { Pose } from '../net/timeline';
import { createEffects } from './effects';

const CAMERA_DISTANCE = 6;
const HUNTER_EYE = 1.65;
/** How high above the ground a hunter's name floats. */
const LABEL_HEIGHT = 2.3;
/** Where a name floats over each kind of character, and how far away a teammate's name can be read. */
const LABEL_OVER: Record<Look, number> = { hunter: LABEL_HEIGHT, stag: 2.1, doe: 1.75 };
const TEAMMATE_RANGE = 30;
const TEAMMATE_COLOUR = '#9be7a6';

/** How far the third-person camera can sit back before a trunk or rock blocks the view. */
function clearDistance(obstacles: Obstacle[], from: THREE.Vector3, back: THREE.Vector3): number {
  const flat = Math.hypot(back.x, back.z);
  if (flat < 0.001) return CAMERA_DISTANCE;
  const dx = back.x / flat;
  const dz = back.z / flat;
  let distance = CAMERA_DISTANCE;
  for (const o of obstacles) {
    // The pond is flat, so it never hides anything.
    if (o.radius > 3) continue;
    const along = (o.x - from.x) * dx + (o.z - from.z) * dz;
    const off = Math.abs((o.x - from.x) * dz - (o.z - from.z) * dx);
    const reach = o.radius * 0.8 + 0.2;
    if (along <= 0 || off >= reach) continue;
    distance = Math.min(distance, Math.max(along - Math.sqrt(reach ** 2 - off ** 2), 1.2) / flat);
  }
  return distance;
}

function viewModel(assets: Assets): THREE.Object3D {
  const holder = new THREE.Group();
  const crossbow = assets.crossbow.clone();
  crossbow.rotation.y = Math.PI;
  crossbow.scale.setScalar(0.44);
  holder.add(crossbow);
  holder.position.set(0.24, -0.31, -0.66);
  return holder;
}

export interface Frame {
  time: number;
  dt: number;
  /** Null between rounds, when the camera drifts around the forest. */
  poses: Pose[] | null;
  yaw: number;
  pitch: number;
  /** Set once you are out of the round: a camera you fly around freely. */
  watching?: { x: number; y: number; z: number };
  /** Where the mushrooms are growing. */
  mushrooms: readonly { x: number; z: number }[];
  /** Whether to float a marker over each, which only deer players get. */
  mark: boolean;
  /** Whether the final chase has begun, which turns the forest dark. */
  dark?: boolean;
}

export function createView(parent: HTMLElement, forest: Forest, assets: Assets) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  parent.appendChild(renderer.domElement);

  const world = buildWorld(forest, assets);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 250);
  const held = viewModel(assets);
  camera.add(held);
  const markers = createMarkers();
  const mushrooms = createMushrooms();
  // A ring only you can see, so you do not lose your own deer in the herd.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 0.82, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, opacity: 0.8, depthWrite: false }),
  );
  world.scene.add(camera, markers.group, mushrooms.group, ring);

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  /** Low graphics draws fewer pixels and a simpler forest. */
  const setQuality = (low: boolean) => {
    const sharpest = low ? 1 : 1.5;
    renderer.setPixelRatio(Math.min(devicePixelRatio, sharpest) * (low ? 0.7 : 1));
    world.setQuality(low);
    resize();
  };
  setQuality(false);

  const effects = createEffects(world.scene);
  /** How far the crossbow is still kicked back after a shot, from 1 to 0. */
  let recoil = 0;
  /** How dark the forest is now, from 0 (day) to 1. */
  let darkness = 0;
  const rest = held.position.clone();

  let cast: { figures: Figure[]; looks: Look[]; labels: Map<number, THREE.Sprite>; you: number; role: Role } | null = null;
  const pivot = new THREE.Vector3();
  const back = new THREE.Vector3();

  const clear = () => {
    for (const figure of cast?.figures ?? []) world.scene.remove(figure.root);
    for (const label of cast?.labels.values() ?? []) {
      label.material.map?.dispose();
      label.material.dispose();
    }
    cast = null;
    effects.clear();
  };

  return {
    canvas: renderer.domElement,
    renderer,
    clear,
    setQuality,

    /** Puts the characters for a new round into the forest. */
    populate(looks: Look[], you: number, role: Role, names: (string | null)[] = []): void {
      clear();
      const labels = new Map<number, THREE.Sprite>();
      const figures = looks.map((look) => {
        const figure = new Figure(look, assets);
        // Hidden until the first update says where it is.
        figure.root.visible = false;
        world.scene.add(figure.root);
        return figure;
      });
      figures.forEach((figure, i) => {
        const name = names[i];
        if (!name) return;
        const label = nameLabel(name, looks[i] === 'hunter' ? undefined : TEAMMATE_COLOUR);
        label.position.y = LABEL_OVER[looks[i]];
        figure.root.add(label);
        labels.set(i, label);
      });
      cast = { figures, looks, labels, you, role };
    },

    /** Marks the moment a hunter is knocked down. */
    impact(at: Vector): void {
      effects.impact(new THREE.Vector3(...at));
    },

    /** Shows a bolt's flight. `mine` starts it at your own crossbow. */
    shot(from: Vector, to: Vector, outcome: 'caught' | 'deer' | 'miss' | 'friend', mine: boolean): void {
      const start = new THREE.Vector3(...from);
      if (mine) {
        recoil = 1;
        camera.updateMatrixWorld();
        start.set(0.2, -0.22, -0.9).applyMatrix4(camera.matrixWorld);
      } else {
        // Roughly where the other hunter holds the crossbow.
        start.y = 1.1;
      }
      effects.bolt(start, new THREE.Vector3(...to), outcome);
    },

    draw({ time, dt, poses, yaw, pitch, mushrooms: growing, mark, watching, dark = false }: Frame): void {
      // Eased, so the light fades over a few seconds instead of switching off.
      const target = dark ? 1 : 0;
      if (darkness !== target) {
        darkness = Math.abs(target - darkness) < 0.005 ? target : darkness + (target - darkness) * Math.min(dt * 1.2, 1);
        world.setDarkness(darkness);
      }
      const active = cast && poses ? { ...cast, poses } : null;
      // Someone watching is neither a deer nor a hunter any more.
      const role = watching ? undefined : active?.role;
      ring.visible = role === 'deer';
      held.visible = role === 'hunter';
      treeFade.value = role === 'hunter' ? 0 : 1;
      recoil = Math.max(recoil - dt * 4, 0);
      held.position.copy(rest);
      held.position.z += recoil * 0.12;
      held.rotation.x = recoil * 0.25;
      effects.update(dt);

      if (!active) {
        // A slow tour behind the menus.
        const angle = time * 0.04;
        // High enough to pass over the tree tops.
        camera.position.set(Math.cos(angle) * 30, 15, Math.sin(angle) * 30);
        camera.lookAt(0, 0, 0);
        pivot.set(0, 0, 0);
      } else {
        active.figures.forEach((figure, i) => {
          const pose = active.poses[i];
          if (!pose) return;
          figure.root.visible = !(role === 'hunter' && i === active.you);
          figure.root.position.set(pose.x, 0, pose.z);
          figure.root.rotation.y = pose.heading;
          figure.update(dt, pose);
          // The name follows a character who has been knocked down.
          const label = active.labels.get(i);
          if (label) {
            const look = active.looks[i];
            label.position.y = pose.down ? 0.9 : LABEL_OVER[look];
            // A teammate's name can be read only when they are fairly close.
            const from = watching ?? active.poses[active.you];
            label.visible = look === 'hunter' || Math.hypot(pose.x - from.x, pose.z - from.z) < TEAMMATE_RANGE;
          }
        });
        const mine = active.poses[active.you];
        camera.rotation.set(pitch, yaw, 0, 'YXZ');
        pivot.set(mine.x, 0, mine.z);
        if (watching) {
          camera.position.set(watching.x, watching.y, watching.z);
          pivot.set(watching.x, 0, watching.z);
        } else if (role === 'hunter') {
          camera.position.copy(pivot).y = HUNTER_EYE;
        } else {
          ring.position.set(mine.x, 0.06, mine.z);
          pivot.y = 1.9;
          back.set(0, 0, 1).applyEuler(camera.rotation);
          camera.position.copy(pivot).addScaledVector(back, clearDistance(forest.obstacles, pivot, back));
          camera.position.y = Math.max(camera.position.y, 0.35);
          pivot.y = 0;
        }
      }

      mushrooms.update(time, growing);
      markers.update(time, pivot, mark ? growing : []);
      world.update(time, pivot);
      renderer.render(world.scene, camera);
    },
  };
}
