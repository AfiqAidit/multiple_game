// A bolt's trail and the flash where it lands.
import * as THREE from 'three';

/** Seconds a trail stays visible. */
const LIFE = 1.2;
const FLASH = { caught: '#ff5a4f', deer: '#ffd166', miss: '#ffffff', friend: '#ff9d4d' };

export function createEffects(scene: THREE.Scene) {
  const live: { group: THREE.Group; age: number; trail: THREE.Mesh; flash: THREE.Mesh }[] = [];
  const shaft = new THREE.CylinderGeometry(0.018, 0.018, 1, 6).rotateX(Math.PI / 2);
  const burst = new THREE.IcosahedronGeometry(0.16, 1);
  const bolt = new THREE.ConeGeometry(0.05, 0.5, 6).rotateX(Math.PI / 2);

  const remove = (index: number) => {
    const [{ group, trail, flash }] = live.splice(index, 1);
    (trail.material as THREE.Material).dispose();
    (flash.material as THREE.Material).dispose();
    scene.remove(group);
  };

  return {
    bolt(from: THREE.Vector3, to: THREE.Vector3, outcome: keyof typeof FLASH): void {
      const material = (color: string) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
      const trail = new THREE.Mesh(shaft, material('#fff3cf'));
      trail.position.lerpVectors(from, to, 0.5);
      trail.scale.z = from.distanceTo(to);
      trail.lookAt(to);
      const flash = new THREE.Mesh(burst, material(FLASH[outcome]));
      flash.position.copy(to);
      const group = new THREE.Group();
      group.add(trail, flash);
      // A bolt that missed stays stuck where it landed until the effect fades.
      if (outcome === 'miss') {
        const stuck = new THREE.Mesh(bolt, new THREE.MeshStandardMaterial({ color: '#6b4a2b' }));
        stuck.position.copy(to);
        stuck.lookAt(to.clone().multiplyScalar(2).sub(from));
        group.add(stuck);
      }
      scene.add(group);
      live.push({ group, age: 0, trail, flash });
    },

    /** The burst where a hunter is knocked off their feet. */
    impact(at: THREE.Vector3): void {
      // A bolt with no length leaves only its flash.
      this.bolt(at, at, 'caught');
    },

    update(dt: number): void {
      for (let i = live.length - 1; i >= 0; i--) {
        const effect = live[i];
        effect.age += dt;
        const left = 1 - effect.age / LIFE;
        if (left <= 0) {
          remove(i);
          continue;
        }
        (effect.trail.material as THREE.MeshBasicMaterial).opacity = Math.max(left * 2 - 1, 0);
        (effect.flash.material as THREE.MeshBasicMaterial).opacity = left;
        effect.flash.scale.setScalar(1 + (1 - left) * 2.5);
      }
    },

    clear(): void {
      while (live.length > 0) remove(0);
    },
  };
}
