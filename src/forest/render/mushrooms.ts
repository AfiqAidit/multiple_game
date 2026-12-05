// The mushrooms that deer eat. Built from simple shapes, so they need no model files.
import * as THREE from 'three';

const stem = new THREE.CylinderGeometry(0.06, 0.08, 0.3, 10);
const cap = new THREE.SphereGeometry(0.24, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const spot = new THREE.SphereGeometry(0.035, 6, 4);
const stemMaterial = new THREE.MeshStandardMaterial({ color: '#f1e6d0', roughness: 0.9 });
const capMaterial = new THREE.MeshStandardMaterial({ color: '#d9382b', roughness: 0.7, emissive: '#5a0d08' });
const spotMaterial = new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.8 });

/** One mushroom with a smaller one beside it. */
function cluster(): THREE.Group {
  const group = new THREE.Group();
  const add = (x: number, z: number, size: number) => {
    const one = new THREE.Group();
    const top = new THREE.Mesh(cap, capMaterial);
    top.position.y = 0.3;
    const foot = new THREE.Mesh(stem, stemMaterial);
    foot.position.y = 0.15;
    one.add(foot, top);
    for (const [dx, dz] of [[0.1, 0.05], [-0.08, 0.1], [0.02, -0.12], [-0.12, -0.04]]) {
      const dot = new THREE.Mesh(spot, spotMaterial);
      // Placed on the curve of the cap.
      const y = 0.3 + Math.sqrt(Math.max(0.24 ** 2 - dx ** 2 - dz ** 2, 0)) - 0.01;
      dot.position.set(dx, y, dz);
      one.add(dot);
    }
    one.position.set(x, 0, z);
    one.scale.setScalar(size);
    group.add(one);
  };
  add(0, 0, 1.3);
  add(0.3, 0.12, 0.8);
  return group;
}

export interface Mushrooms {
  group: THREE.Group;
  update: (time: number, places: readonly { x: number; z: number }[]) => void;
}

export function createMushrooms(): Mushrooms {
  const group = new THREE.Group();
  const items: THREE.Group[] = [];
  return {
    group,
    update(time, places) {
      while (items.length < places.length) {
        const made = cluster();
        group.add(made);
        items.push(made);
      }
      items.forEach((item, i) => {
        const place = places[i];
        item.visible = place !== undefined;
        if (!place) return;
        item.position.set(place.x, 0, place.z);
        // Turned a little so they do not all look the same.
        item.rotation.y = i * 2.4;
        item.scale.setScalar(1 + Math.sin(time * 1.5 + i) * 0.015);
      });
    },
  };
}
