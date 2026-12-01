// Loads the CC0 models listed in public/assets/CREDITS.md.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { joinColouredPieces } from './merge';

const SCENERY = {
  gltf: [
    'BirchTree_1', 'BirchTree_2', 'BirchTree_3', 'MapleTree_1', 'MapleTree_2', 'MapleTree_3',
    'DeadTree_2', 'DeadTree_6', 'Bush', 'Bush_Large', 'Flower_1_Clump', 'Flower_2_Clump',
    'Grass_Large', 'Grass_Small',
  ],
  obj: ['PineTree_1', 'PineTree_3', 'PineTree_5', 'Rock_1', 'Rock_3', 'Rock_5'],
};

export interface Assets {
  scenery: Map<string, THREE.Object3D>;
  doe: GLTF;
  stag: GLTF;
  hunter: GLTF;
  hunterClips: THREE.AnimationClip[];
  crossbow: THREE.Object3D;
}

const base = `${import.meta.env.BASE_URL}assets/`;

/**
 * Set to 0 to keep trees solid. The hunter's view does, so that walking close to
 * a tree never lets the hunter see through it.
 */
export const treeFade = { value: 1 };

/**
 * Dissolves parts of trees that are right in front of the camera, so a branch
 * never hides your deer. Bushes stay solid because they are meant to give cover.
 */
export function fadeNearCamera(material: THREE.Material): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.treeFade = treeFade;
    shader.fragmentShader = `uniform float treeFade;\n${shader.fragmentShader}`.replace(
      '#include <alphatest_fragment>',
      `#include <alphatest_fragment>
      float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (treeFade > 0.5 && smoothstep(3.5, 6.5, length(vViewPosition)) <= noise) discard;`,
    );
  };
  material.customProgramCacheKey = () => 'fade-near-camera';
}

/** Leaves and petals are cut-outs, so draw them as solid or fully clear. */
function prepare(material: THREE.MeshStandardMaterial): void {
  material.side = THREE.DoubleSide;
  material.transparent = false;
  material.depthWrite = true;
  const cutOut = /Leaves|Flowers/.test(material.name);
  if (cutOut) material.alphaTest = 0.5;
  if (/Tree_(Leaves|Bark)/.test(material.name)) fadeNearCamera(material);
  // A little self-light keeps foliage bright, matching the cartoon style.
  if (material.map && (cutOut || material.name === 'Grass' || material.name === 'Rock')) {
    material.emissive.set('#ffffff');
    material.emissiveMap = material.map;
    material.emissiveIntensity = material.name === 'Rock' ? 0.45 : 0.16;
  }
}

/**
 * The bush models arrange their leaf cards on a box, which looks square here.
 * This moves each card onto a ball around the same centre, facing outwards.
 */
function roundOff(model: THREE.Object3D): void {
  const meshes: THREE.Mesh[] = [];
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) meshes.push(child);
  });
  const bounds = new THREE.Box3();
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox();
    bounds.union(mesh.geometry.boundingBox!);
  }
  const centre = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = ((size.x + size.y + size.z) / 6) * 1.1;
  const card = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  const along = new THREE.Vector3();
  const across = new THREE.Vector3();
  const turn = new THREE.Quaternion();

  for (const { geometry } of meshes) {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    // Every card is four vertices in a row.
    for (let first = 0; first + 3 < position.count; first += 4) {
      card.set(0, 0, 0);
      for (let i = first; i < first + 4; i++) card.add(vertex.fromBufferAttribute(position, i));
      card.divideScalar(4);
      const outwards = card.clone().sub(centre).normalize();
      const target = outwards.clone().multiplyScalar(radius).add(centre);
      along.fromBufferAttribute(position, first + 1).sub(vertex.fromBufferAttribute(position, first));
      across.fromBufferAttribute(position, first + 2).sub(vertex);
      turn.setFromUnitVectors(along.cross(across).normalize(), outwards);
      for (let i = first; i < first + 4; i++) {
        // Slightly larger cards close the gaps between them.
        vertex.fromBufferAttribute(position, i).sub(card).multiplyScalar(1.35).applyQuaternion(turn).add(target);
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
        // Light the bush as one soft shape rather than as flat cards.
        normal.setXYZ(i, outwards.x, outwards.y, outwards.z);
      }
    }
  }

  // A leafy ball in the middle, so you cannot see straight through the bush.
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(radius * 0.86, 2).translate(centre.x, centre.y, centre.z),
    new THREE.MeshStandardMaterial({ name: 'Bush_Core', color: '#4f9410', emissive: '#142802', roughness: 1 }),
  );
  core.name = 'core';
  meshes[0].add(core);
}

export async function loadAssets(onProgress: (done: number, total: number) => void): Promise<Assets> {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, done, total) => onProgress(done, total);
  const gltfLoader = new GLTFLoader(manager);
  const objLoader = new OBJLoader(manager);
  const textures = new THREE.TextureLoader(manager);
  const gltf = (path: string) => gltfLoader.loadAsync(base + path);

  const texture = async (file: string) => {
    const result = await textures.loadAsync(`${base}nature/${file}`);
    result.colorSpace = THREE.SRGBColorSpace;
    result.wrapS = result.wrapT = THREE.RepeatWrapping;
    return result;
  };
  const standard = async (name: string, file: string) =>
    new THREE.MeshStandardMaterial({ name, map: await texture(file), roughness: 0.9 });

  // The pine trees and rocks only come as OBJ files, so their materials are made here.
  const objMaterials = new Map<string, THREE.MeshStandardMaterial>(
    await Promise.all(
      [
        ['PineTree_Bark', 'PineTree_Bark.jpg'],
        ['PineTree_Leaves', 'PineTree_Leaves.png'],
        ['Rock', 'Rocks.jpg'],
      ].map(async ([name, file]) => [name, await standard(name, file)] as const),
    ),
  );
  objMaterials.get('Rock')!.color.set('#e4e8da');

  const scenery = new Map<string, THREE.Object3D>();
  await Promise.all([
    ...SCENERY.gltf.map(async (name) => {
      scenery.set(name, (await gltf(`nature/${name}.gltf`)).scene);
    }),
    ...SCENERY.obj.map(async (name) => {
      const model = await objLoader.loadAsync(`${base}nature/${name}.obj`);
      model.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const swap = (m: THREE.Material) => objMaterials.get(m.name) ?? m;
        child.material = Array.isArray(child.material) ? child.material.map(swap) : swap(child.material);
      });
      scenery.set(name, model);
    }),
  ]);
  for (const [name, model] of scenery) {
    if (name.startsWith('Bush')) roundOff(model);
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      for (const m of [child.material].flat()) prepare(m as THREE.MeshStandardMaterial);
    });
  }

  const [doe, stag, hunter, movement, general, crossbow] = await Promise.all(
    [
      'animals/deer.glb',
      'animals/stag.glb',
      'hunter/ranger.glb',
      'hunter/MovementBasic.glb',
      'hunter/General.glb',
      'hunter/crossbow.gltf',
    ].map(gltf),
  );

  for (const animal of [doe, stag]) joinColouredPieces(animal.scene);

  return {
    scenery,
    doe,
    stag,
    hunter,
    hunterClips: [...movement.animations, ...general.animations],
    crossbow: crossbow.scene,
  };
}
