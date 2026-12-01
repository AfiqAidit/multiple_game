import * as THREE from 'three';
import { BODY } from '../sim/constants';

/** A simple original figure with swinging limbs. Replace with a proper model later. */
export class Character {
  readonly model = new THREE.Group();
  private readonly upper = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly arms: THREE.Group[] = [];
  private stride = 0;
  private crouch = 0;

  constructor(shirt = '#2b6cb0') {
    const skin = new THREE.MeshStandardMaterial({ color: '#c68d66', roughness: 0.8 });
    const top = new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.9 });
    const trousers = new THREE.MeshStandardMaterial({ color: '#2d3340', roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: '#1d1a19', roughness: 0.7 });

    const part = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      return mesh;
    };

    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.13, 0.82, 0);
      leg.add(part(0.2, 0.72, 0.22, trousers, 0, -0.36, 0), part(0.22, 0.12, 0.32, dark, 0, -0.76, -0.04));
      this.legs.push(leg);
      this.model.add(leg);

      const arm = new THREE.Group();
      arm.position.set(side * 0.34, 0.58, 0);
      arm.add(part(0.14, 0.42, 0.16, top, 0, -0.18, 0), part(0.12, 0.24, 0.13, skin, 0, -0.5, 0));
      this.arms.push(arm);
      this.upper.add(arm);
    }

    this.upper.position.y = 0.82;
    // The figure faces -Z, matching a yaw of zero.
    this.upper.add(
      part(0.52, 0.64, 0.3, top, 0, 0.32, 0),
      part(0.36, 0.34, 0.34, skin, 0, 0.82, 0),
      part(0.39, 0.12, 0.37, dark, 0, 0.99, 0),
      part(0.06, 0.05, 0.02, dark, -0.08, 0.85, -0.175),
      part(0.06, 0.05, 0.02, dark, 0.08, 0.85, -0.175),
    );
    this.model.add(this.upper);
  }

  update(dt: number, speed: number, grounded: boolean, crouched: boolean): void {
    this.crouch += ((crouched ? 1 : 0) - this.crouch) * Math.min(dt * 16, 1);
    this.stride += dt * speed * 2.4;

    const swing = grounded ? Math.sin(this.stride) * Math.min(speed / 5, 1) * 0.85 : 0.45;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    this.arms[0].rotation.x = grounded ? -swing * 0.8 : -1.1;
    this.arms[1].rotation.x = grounded ? swing * 0.8 : -1.1;

    const hips = 0.82 - 0.62 * this.crouch;
    for (const leg of this.legs) {
      leg.position.y = hips;
      leg.scale.y = hips / 0.82;
    }
    this.upper.position.y = hips;
    this.upper.rotation.x = -0.45 * this.crouch;
    this.upper.scale.setScalar(1 - 0.3 * this.crouch);

    // Keep the drawn figure within the height of the collision shape.
    this.model.scale.y = BODY.standHeight / 1.87;
  }
}
