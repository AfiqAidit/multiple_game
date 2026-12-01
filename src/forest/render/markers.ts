// Floating markers over the places your unfinished missions can be done. Only
// your own screen draws them.
import * as THREE from 'three';
import type { Forest, Spot, SpotKind } from '../layout';

export const SPOT_COLOURS: Record<SpotKind, string> = {
  pond: '#4cc3ff',
  berries: '#ff5d73',
  meadow: '#c795ff',
  scratch: '#ffa53d',
};

const HEIGHT: Record<SpotKind, number> = { pond: 3, berries: 4, meadow: 3, scratch: 6.4 };

export interface Markers {
  group: THREE.Group;
  update: (time: number, viewer: THREE.Vector3, wanted: ReadonlySet<Spot>) => void;
}

export function createMarkers(forest: Forest): Markers {
  const geometry = new THREE.OctahedronGeometry(0.42);
  const group = new THREE.Group();
  const items = forest.spots.map((spot) => {
    // Drawn on top of the trees, so a marker can be found from anywhere.
    const material = (color: string, opacity: number) =>
      new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(geometry, material(SPOT_COLOURS[spot.kind], 0.92));
    const edge = new THREE.Mesh(geometry, material('#ffffff', 0.55));
    edge.scale.setScalar(1.35);
    edge.renderOrder = 10;
    mesh.renderOrder = 11;
    const marker = new THREE.Group();
    marker.add(edge, mesh);
    marker.scale.y = 1.4;
    group.add(marker);
    return { spot, marker };
  });

  return {
    group,
    update(time, viewer, wanted) {
      for (const { spot, marker } of items) {
        marker.visible = wanted.has(spot);
        const distance = Math.hypot(viewer.x - spot.x, viewer.z - spot.z);
        // Grow with distance so far markers stay easy to see.
        const scale = THREE.MathUtils.clamp(distance / 22, 0.55, 1.7);
        marker.scale.set(scale, scale * 1.4, scale);
        marker.position.set(spot.x, HEIGHT[spot.kind] + Math.sin(time * 2.2) * 0.18, spot.z);
        marker.rotation.y = time * 1.2;
      }
    },
  };
}
