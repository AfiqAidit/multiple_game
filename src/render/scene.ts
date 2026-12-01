import * as THREE from 'three';
import type { Part, PropType, StaticBox } from '../sim/map';
import { boxGeometry, material } from './textures';

function shadowed(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function partMesh(part: Part): THREE.Mesh {
  const [a, b, c] = part.size;
  const geometry =
    part.shape === 'box'
      ? boxGeometry(a, b, c, part.surface)
      : part.shape === 'cylinder'
        ? new THREE.CylinderGeometry(a, a, b, 24)
        : new THREE.SphereGeometry(a, 24, 16);
  const mesh = shadowed(new THREE.Mesh(geometry, material(part.surface)));
  mesh.position.set(...part.offset);
  return mesh;
}

export function propModel(type: PropType): THREE.Group {
  const group = new THREE.Group();
  group.add(...type.parts.map(partMesh));
  return group;
}

export function buildScene(statics: StaticBox[]): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#aecbe0');

  for (const s of statics) {
    const mesh = shadowed(new THREE.Mesh(boxGeometry(...s.size, s.surface), material(s.surface)));
    mesh.position.set(...s.at);
    mesh.rotation.x = s.tiltX ?? 0;
    scene.add(mesh);
  }

  scene.add(new THREE.HemisphereLight('#e8f1ff', '#7a6a58', 1.5));

  const sun = new THREE.DirectionalLight('#fff1da', 2.2);
  sun.position.set(9, 18, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 50 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  return scene;
}
