// Floating markers over the mushrooms, so a deer can find one from anywhere. Only
// deer players see them: they are drawn on top of the trees.
import * as THREE from 'three';

const COLOUR = '#ffd95a';
const HEIGHT = 2.6;

export interface Markers {
  group: THREE.Group;
  update: (time: number, viewer: THREE.Vector3, places: readonly { x: number; z: number }[]) => void;
}

export function createMarkers(): Markers {
  const geometry = new THREE.OctahedronGeometry(0.34);
  const group = new THREE.Group();
  const material = (color: string, opacity: number) =>
    new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, fog: false });
  const items: THREE.Group[] = [];

  const make = () => {
    const mesh = new THREE.Mesh(geometry, material(COLOUR, 0.92));
    const edge = new THREE.Mesh(geometry, material('#ffffff', 0.55));
    edge.scale.setScalar(1.35);
    edge.renderOrder = 10;
    mesh.renderOrder = 11;
    const marker = new THREE.Group();
    marker.add(edge, mesh);
    group.add(marker);
    items.push(marker);
    return marker;
  };

  return {
    group,
    update(time, viewer, places) {
      while (items.length < places.length) make();
      items.forEach((marker, i) => {
        const place = places[i];
        marker.visible = place !== undefined;
        if (!place) return;
        const distance = Math.hypot(viewer.x - place.x, viewer.z - place.z);
        // Grow with distance so far markers stay easy to see.
        const scale = THREE.MathUtils.clamp(distance / 22, 0.55, 1.7);
        marker.scale.set(scale, scale * 1.4, scale);
        marker.position.set(place.x, HEIGHT + Math.sin(time * 2.2 + i) * 0.15, place.z);
        marker.rotation.y = time * 1.2;
      });
    },
  };
}
