// Animated models for deer and the hunter.
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Look } from '../game';
import type { Activity } from '../layout';
import type { Mover } from '../mover';
import { MODEL_HEIGHT } from '../shooting';
import type { Assets } from './assets';

interface Gaits {
  idle: string;
  walk: string;
  run: string;
  /** Ground speed at which each clip plays at its normal rate. */
  walkPace: number;
  runPace: number;
  activity: Record<Activity, string>;
  /** Played once when knocked down. */
  death: string;
}

const DEER_GAITS: Gaits = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Gallop',
  death: 'Death',
  walkPace: 1.5,
  runPace: 6.5,
  activity: { graze: 'Eating', drink: 'Eating', rub: 'Attack_Headbutt', look: 'Idle_2', headbutt: 'Attack_Headbutt' },
};

const HUNTER_GAITS: Gaits = {
  idle: 'Idle_A',
  walk: 'Walking_A',
  run: 'Running_A',
  death: 'Death_A',
  walkPace: 2.2,
  runPace: 4.6,
  activity: { graze: 'Idle_B', drink: 'Idle_B', rub: 'Idle_B', look: 'Idle_B', headbutt: 'Idle_B' },
};

const templates = new Map<Look, number>();

export class Figure {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips: THREE.AnimationClip[];
  private readonly gaits: Gaits;
  private current?: THREE.AnimationAction;

  constructor(look: Look, assets: Assets) {
    const source = look === 'hunter' ? assets.hunter : look === 'stag' ? assets.stag : assets.doe;
    let scale = templates.get(look);
    if (scale === undefined) {
      source.scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(source.scene, true);
      scale = MODEL_HEIGHT[look] / (bounds.max.y - bounds.min.y);
      templates.set(look, scale);
    }

    const model = clone(source.scene);
    model.scale.multiplyScalar(scale);
    // These models face +Z, while a heading of zero means -Z.
    model.rotation.y = Math.PI;
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      // Animated limbs can leave the resting bounds, which would hide the model early.
      child.frustumCulled = false;
      // Fur and cloth are matte.
      for (const m of [child.material].flat() as THREE.MeshStandardMaterial[]) {
        m.roughness = 0.95;
        m.metalness = 0;
      }
    });
    this.root.add(model);

    if (look === 'hunter') {
      const hand = model.getObjectByName('handslotr');
      hand?.add(assets.crossbow.clone());
    }

    this.gaits = look === 'hunter' ? HUNTER_GAITS : DEER_GAITS;
    this.clips = look === 'hunter' ? assets.hunterClips : source.animations;
    this.mixer = new THREE.AnimationMixer(model);
    this.play(this.gaits.idle, 1);
    // Start at different moments so the herd does not move in step.
    this.mixer.update(Math.random() * 3);
  }

  update(dt: number, mover: Pick<Mover, 'speed' | 'activity'> & { down?: boolean }): void {
    const { gaits } = this;
    const between = (gaits.walkPace + gaits.runPace) / 2;
    if (mover.down) this.play(gaits.death, 1, true);
    else if (mover.speed > between) this.play(gaits.run, mover.speed / gaits.runPace);
    else if (mover.speed > 0.15) this.play(gaits.walk, Math.max(mover.speed / gaits.walkPace, 0.5));
    else this.play(mover.activity ? gaits.activity[mover.activity] : gaits.idle, 1);
    this.mixer.update(dt);
  }

  private play(name: string, rate: number, once = false): void {
    const clip = THREE.AnimationClip.findByName(this.clips, name);
    if (!clip) throw new Error(`Missing animation ${name}`);
    const next = this.mixer.clipAction(clip);
    next.timeScale = rate;
    if (next === this.current) return;
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    // A single play holds its last pose, so a fallen deer stays down.
    next.clampWhenFinished = once;
    next.fadeIn(once ? 0.1 : 0.25).play();
    this.current?.fadeOut(0.25);
    this.current = next;
  }
}
