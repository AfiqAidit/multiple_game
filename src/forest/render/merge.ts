// The deer models come in one piece per colour. Drawing 45 of them that way
// costs hundreds of separate draw calls, so the pieces are joined into one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const KEPT = ['position', 'normal', 'skinIndex', 'skinWeight'];

/** Joins animated, single-colour pieces that move with the same bones. Changes the model. */
export function joinColouredPieces(model: THREE.Object3D): void {
  const groups = new Map<string, THREE.SkinnedMesh[]>();
  model.traverse((child) => {
    if (!(child instanceof THREE.SkinnedMesh)) return;
    const material = child.material as THREE.MeshStandardMaterial;
    // A textured piece cannot be swapped for a plain colour.
    if (Array.isArray(child.material) || material.map) return;
    const key = `${child.parent?.uuid}|${child.skeleton.bones.map((bone) => bone.uuid).join()}`;
    groups.set(key, [...(groups.get(key) ?? []), child]);
  });

  for (const pieces of groups.values()) {
    if (pieces.length < 2) continue;
    const coloured = pieces.map((piece) => {
      const geometry = piece.geometry.clone();
      const material = piece.material as THREE.MeshStandardMaterial;
      // A piece drawn with its own point colours has them tinted by its material.
      const own = material.vertexColors ? piece.geometry.getAttribute('color') : undefined;
      for (const name of Object.keys(geometry.attributes)) {
        if (!KEPT.includes(name)) geometry.deleteAttribute(name);
      }
      const count = geometry.getAttribute('position').count;
      const colours = new Float32Array(count * 3);
      const colour = new THREE.Color();
      for (let i = 0; i < count; i++) {
        if (own) colour.fromBufferAttribute(own as THREE.BufferAttribute, i).multiply(material.color);
        else colour.copy(material.color);
        colour.toArray(colours, i * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      return geometry;
    });
    const geometry = mergeGeometries(coloured);
    // Pieces stored in different formats stay separate.
    if (!geometry) continue;

    const [first] = pieces;
    const material = new THREE.MeshStandardMaterial({ name: 'joined', vertexColors: true });
    const joined = new THREE.SkinnedMesh(geometry, material);
    joined.name = first.name;
    joined.position.copy(first.position);
    joined.quaternion.copy(first.quaternion);
    joined.scale.copy(first.scale);
    joined.bind(first.skeleton, first.bindMatrix);
    first.parent!.add(joined);
    for (const piece of pieces) piece.removeFromParent();
  }
}
