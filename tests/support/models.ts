// Reads the real deer models, to check what a hunter sees against what can be hit.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MODEL_HEIGHT } from '../../src/forest/shooting';

export async function loadModel(file: string): Promise<GLTF> {
  const data = readFileSync(new URL(`../../public/assets/${file}`, import.meta.url));
  const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  return new GLTFLoader().parseAsync(buffer, '');
}

/**
 * Points on a deer's surface partway through an animation, in metres: how far
 * forward, how high and how far to the side.
 */
export async function surface(look: 'doe' | 'stag', clip: string, at = 0.5) {
  const gltf = await loadModel(`animals/${look === 'doe' ? 'deer' : 'stag'}.glb`);
  const model = gltf.scene;
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  // The same sizing as the game uses to draw it.
  model.scale.multiplyScalar(MODEL_HEIGHT[look] / (bounds.max.y - bounds.min.y));

  const mixer = new THREE.AnimationMixer(model);
  const animation = THREE.AnimationClip.findByName(gltf.animations, clip)!;
  mixer.clipAction(animation).play();
  mixer.setTime(animation.duration * at);
  model.updateMatrixWorld(true);

  const points: { forward: number; up: number; side: number; antler: boolean }[] = [];
  const vertex = new THREE.Vector3();
  model.traverse((child) => {
    if (!(child instanceof THREE.SkinnedMesh)) return;
    child.skeleton.update();
    const count = child.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i++) {
      child.getVertexPosition(i, vertex).applyMatrix4(child.matrixWorld);
      // The models face +Z.
      points.push({ forward: vertex.z, up: vertex.y, side: vertex.x, antler: false });
    }
  });
  return points;
}
