import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createSlowWatch, SLOW_FPS } from '../src/client/graphicsSettings';
import { joinColouredPieces } from '../src/forest/render/merge';
import { loadModel } from './support/models';

describe('noticing a slow laptop', () => {
  const play = (fps: number, seconds: number, watch = createSlowWatch()) => {
    let told = 0;
    for (let i = 0; i < seconds * fps; i++) told += Number(watch(1 / fps));
    return told;
  };

  it('speaks up once when drawing stays slow', () => {
    expect(play(SLOW_FPS - 8, 30)).toBe(1);
  });

  it('stays quiet when drawing is smooth', () => {
    expect(play(60, 30)).toBe(0);
  });

  it('ignores the long gaps of a background tab', () => {
    expect(play(2, 60)).toBe(0);
  });
});

describe('joining a deer into one piece', () => {
  /** Every drawn point and its colour, partway through an animation. */
  async function drawn(file: string, join: boolean) {
    const gltf = await loadModel(file);
    if (join) joinColouredPieces(gltf.scene);
    const mixer = new THREE.AnimationMixer(gltf.scene);
    mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'Eating')!).play();
    mixer.setTime(1.5);
    gltf.scene.updateMatrixWorld(true);

    let meshes = 0;
    const points: string[] = [];
    const vertex = new THREE.Vector3();
    gltf.scene.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      meshes++;
      if (child instanceof THREE.SkinnedMesh) child.skeleton.update();
      const material = child.material as THREE.MeshStandardMaterial;
      const colours = child.geometry.getAttribute('color');
      for (let i = 0; i < child.geometry.getAttribute('position').count; i++) {
        (child as THREE.Mesh).getVertexPosition(i, vertex).applyMatrix4(child.matrixWorld);
        const colour = material.color.clone();
        if (material.vertexColors) {
          colour.multiply(new THREE.Color().fromBufferAttribute(colours as THREE.BufferAttribute, i));
        }
        points.push([...vertex.toArray(), colour.r, colour.g, colour.b].map((n) => n.toFixed(3)).join());
      }
    });
    return { meshes, points: points.sort() };
  }

  it.each(['animals/deer.glb', 'animals/stag.glb'])(
    '%s looks and moves the same with fewer draw calls',
    async (file) => {
      const before = await drawn(file, false);
      const after = await drawn(file, true);
      expect(after.meshes).toBeLessThan(before.meshes);
      expect(after.meshes).toBeLessThanOrEqual(2);
      expect(after.points).toEqual(before.points);
    },
    30_000,
  );
});
