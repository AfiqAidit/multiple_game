import * as THREE from 'three';
import { PLAY_RADIUS, POND, POND_RADIUS, randomFrom, type Forest, type Placement } from '../layout';
import { fadeNearCamera, type Assets } from './assets';

const HORIZON = '#cfe9e4';
/** The sky, light and fog when the final chase has made the forest dark. */
const DARK = { horizon: '#2b1015', top: '#05060d', fog: '#160b10', sky: 0.18, sun: 0.28 };

/** Scenery that can be thinned out, and the share kept in low graphics. */
interface Thinnable {
  copies: THREE.InstancedMesh;
  full: number;
  keep: number;
}

/**
 * Only decoration is thinned. Trees, rocks and bushes inside the forest hide
 * deer and stop bolts, so everyone must see all of them.
 */
const KEEP = { grass: 0.2, beyondTheEdge: 0.45 };

/** Draws many copies of each model in one go, which keeps the forest fast. */
function plant(scene: THREE.Scene, placements: Placement[], assets: Assets): Thinnable[] {
  const thinnable: Thinnable[] = [];
  const groups = new Map<string, Placement[]>();
  for (const p of placements) {
    const key = `${p.model}|${p.outside ? 'outside' : 'inside'}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }

  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  for (const items of groups.values()) {
    const { model, outside } = items[0];
    const template = assets.scenery.get(model);
    if (!template) throw new Error(`Missing model ${model}`);
    template.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(template, true);
    const size = bounds.max.y - bounds.min.y;
    const centre = bounds.getCenter(new THREE.Vector3());
    const isGrass = model.startsWith('Grass');
    const isTree = model.includes('Tree');

    template.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const geometry = (child.geometry as THREE.BufferGeometry).clone().applyMatrix4(child.matrixWorld);
      // Stand the model on its base, centred on its own footprint.
      geometry.translate(isTree ? 0 : -centre.x, -bounds.min.y, isTree ? 0 : -centre.z);
      const copies = new THREE.InstancedMesh(geometry, child.material, items.length);
      items.forEach((p, i) => {
        const scale = p.height / size;
        matrix.compose(
          new THREE.Vector3(p.x, -(p.sink ?? 0), p.z),
          rotation.setFromAxisAngle(up, p.turn),
          new THREE.Vector3(scale, scale, scale),
        );
        copies.setMatrixAt(i, matrix);
      });
      copies.castShadow = !outside && !isGrass;
      copies.receiveShadow = !outside;
      scene.add(copies);
      const keep = isGrass ? KEEP.grass : outside ? KEEP.beyondTheEdge : 1;
      if (keep < 1) thinnable.push({ copies, full: items.length, keep });
    });
  }
  return thinnable;
}

function ground(forest: Forest): THREE.Mesh {
  const size = 150;
  const geometry = new THREE.PlaneGeometry(size, size, 150, 150).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const colours = new Float32Array(position.count * 3);
  const grass = new THREE.Color('#5f9440');
  const light = new THREE.Color('#8fb84a');
  const dirt = new THREE.Color('#8d6f47');
  const sand = new THREE.Color('#b7a172');
  const colour = new THREE.Color();
  const wave = (x: number, z: number) => Math.sin(x * 0.19 + Math.sin(z * 0.13) * 2) * Math.cos(z * 0.17 - Math.sin(x * 0.11) * 2);
  const smooth = THREE.MathUtils.smoothstep;

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    colour.copy(grass).lerp(light, smooth(wave(x, z), -0.4, 0.8));

    // Worn earth around each activity spot and along trails from the middle.
    let worn = 0;
    for (const spot of forest.spots) {
      if (spot.kind !== 'meadow') worn = Math.max(worn, 1 - smooth(Math.hypot(x - spot.x, z - spot.z), spot.stand - 0.5, spot.stand + 2));
      const length = Math.hypot(spot.x, spot.z);
      const along = THREE.MathUtils.clamp((x * spot.x + z * spot.z) / length ** 2, 0, 1);
      const bend = Math.sin(along * Math.PI * 2) * 1.8;
      const off = Math.hypot(x - spot.x * along - (spot.z / length) * bend, z - spot.z * along + (spot.x / length) * bend);
      worn = Math.max(worn, (1 - smooth(off, 0.3, 1.8)) * 0.75);
    }
    colour.lerp(dirt, worn);
    colour.lerp(sand, 1 - smooth(Math.hypot(x - POND.x, z - POND.z), POND_RADIUS + 0.3, POND_RADIUS + 1.8));
    // A bare track runs inside the fence, and the land beyond it is darker.
    const edge = Math.hypot(x, z) - PLAY_RADIUS;
    colour.lerp(dirt, (1 - smooth(Math.abs(edge + 0.9), 0.5, 1.4)) * 0.85);
    if (edge > 0) colour.multiplyScalar(1 - 0.3 * smooth(edge, 0, 1.5));
    colour.toArray(colours, i * 3);

    // Gentle hills beyond the trees. The playing area stays flat.
    const outside = Math.max(Math.hypot(x, z) - (PLAY_RADIUS + 4), 0);
    position.setY(i, outside * 0.12 * (1 + 0.6 * wave(x * 0.6, z * 0.6)));
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();

  // Fine mottling painted in code, so the ground is not a flat colour up close.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, 256, 256);
  const random = randomFrom(99);
  for (let i = 0; i < 5000; i++) {
    const shade = random() > 0.5 ? 255 : 150;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.25 + random() * 0.5})`;
    ctx.fillRect(random() * 256, random() * 256, 1 + random() * 2, 2 + random() * 5);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(size / 5, size / 5);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = true;
  return mesh;
}

function pond(): { mesh: THREE.Group; update: (time: number) => void } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3f9db5';
  ctx.fillRect(0, 0, 256, 256);
  const random = randomFrom(31);
  ctx.lineWidth = 2;
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = `rgba(215,250,255,${0.12 + random() * 0.3})`;
    const x = random() * 256;
    const y = random() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 14, y - 5, x + 20 + random() * 18, y);
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const group = new THREE.Group();
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(POND_RADIUS + 0.1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.92 }),
  );
  water.position.set(POND.x, 0.04, POND.z);
  water.receiveShadow = true;
  group.add(water);
  return {
    mesh: group,
    update: (time) => map.offset.set(Math.sin(time * 0.11) * 0.2, time * 0.018),
  };
}

const DAY_TOP = '#4f9fe0';

function sky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new THREE.Color(DAY_TOP) }, bottom: { value: new THREE.Color(HORIZON) } },
    vertexShader: `
      varying float height;
      void main() {
        height = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 bottom;
      varying float height;
      void main() {
        gl_FragColor = vec4(mix(bottom, top, smoothstep(0.0, 0.55, height)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(110, 32, 16), material);
}

/** Clusters of red berries sitting on the leaves of the bushes you can eat from. */
function berries(forest: Forest, assets: Assets): THREE.InstancedMesh {
  const clumps = forest.scenery.filter((p) => p.berries);
  const matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);

  // Each bush is a leafy ball. Work out where that ball ends up in the forest.
  const balls = clumps.map((p) => {
    const template = assets.scenery.get(p.model)!;
    template.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(template, true);
    const centre = bounds.getCenter(new THREE.Vector3());
    const core = template.getObjectByName('core') as THREE.Mesh;
    core.geometry.computeBoundingSphere();
    const ball = core.geometry.boundingSphere!.clone().applyMatrix4(core.matrixWorld);
    // The same placing as in `plant`.
    const scale = p.height / (bounds.max.y - bounds.min.y);
    matrix.compose(
      new THREE.Vector3(p.x, -(p.sink ?? 0), p.z),
      new THREE.Quaternion().setFromAxisAngle(up, p.turn),
      new THREE.Vector3(scale, scale, scale),
    );
    ball.center.sub(new THREE.Vector3(centre.x, bounds.min.y, centre.z)).applyMatrix4(matrix);
    ball.radius *= scale;
    return ball;
  });

  const random = randomFrom(57);
  const places: THREE.Vector3[] = [];
  balls.forEach((ball) => {
    // Leaves stand a little proud of the ball, and berries sit among them.
    const reach = ball.radius * 1.16;
    for (let found = 0, tries = 0; found < 11 && tries < 200; tries++) {
      const height = -0.15 + random() * 1.05;
      const angle = random() * Math.PI * 2;
      const flat = Math.sqrt(Math.max(1 - height * height, 0));
      const point = new THREE.Vector3(Math.cos(angle) * flat, height, Math.sin(angle) * flat)
        .multiplyScalar(reach)
        .add(ball.center);
      // Skip spots buried in the ground or inside a neighbouring bush.
      if (point.y < 0.25 || balls.some((o) => o !== ball && o.center.distanceTo(point) < o.radius * 1.08)) continue;
      for (const [dx, dy, dz] of [[0, 0, 0], [0.09, -0.03, 0.02], [0.02, -0.08, 0.08]]) {
        places.push(point.clone().add(new THREE.Vector3(dx, dy, dz)));
      }
      found++;
    }
  });

  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.062, 1),
    new THREE.MeshStandardMaterial({ color: '#d81e3c', emissive: '#4a0610', roughness: 0.3 }),
    places.length,
  );
  places.forEach((point, i) => mesh.setMatrixAt(i, matrix.makeTranslation(point.x, point.y, point.z)));
  return mesh;
}

/** A wooden rail fence, so the edge of the playing area can be seen. */
function fence(): THREE.Group {
  const posts = 128;
  // Just outside where bodies are stopped.
  const radius = PLAY_RADIUS + 0.1;
  const wood = (name: string, color: string) => {
    const material = new THREE.MeshStandardMaterial({ name, color, roughness: 0.9, emissive: color, emissiveIntensity: 0.12 });
    // Like the trees, it must not hide your deer when the camera is outside it.
    fadeNearCamera(material);
    return material;
  };
  const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 1.3, 0.2), wood('post', '#c08d52'), posts);
  const length = 2 * radius * Math.sin(Math.PI / posts);
  const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(length, 0.14, 0.08), wood('rail', '#d3a366'), posts * 2);

  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < posts; i++) {
    const angle = (i / posts) * Math.PI * 2;
    post.setMatrixAt(i, matrix.makeTranslation(Math.cos(angle) * radius, 0.65, Math.sin(angle) * radius));
    // A rail spans the gap to the next post, at two heights.
    const middle = angle + Math.PI / posts;
    const reach = radius * Math.cos(Math.PI / posts);
    turn.setFromAxisAngle(up, Math.PI / 2 - middle);
    [0.6, 1.05].forEach((height, level) => {
      const at = new THREE.Vector3(Math.cos(middle) * reach, height, Math.sin(middle) * reach);
      rail.setMatrixAt(i * 2 + level, matrix.compose(at, turn, one));
    });
  }
  const group = new THREE.Group();
  for (const mesh of [post, rail]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

export interface World {
  scene: THREE.Scene;
  /** Call every frame with the point the view is centred on. */
  update: (time: number, focus: THREE.Vector3) => void;
  /** Low graphics drops shadows and some decoration. */
  setQuality: (low: boolean) => void;
  /** 0 is daylight and 1 is the dark of the final chase. */
  setDarkness: (amount: number) => void;
}

export function buildWorld(forest: Forest, assets: Assets): World {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HORIZON, 28, 95);

  const dome = sky();
  const water = pond();
  scene.add(dome, ground(forest), water.mesh, berries(forest, assets), fence());
  const thinnable = plant(scene, forest.scenery, assets);

  const skyLight = new THREE.HemisphereLight('#dff2ff', '#6d7a3a', 1.5);
  scene.add(skyLight);
  const sun = new THREE.DirectionalLight('#ffe9c2', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 90 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  const skyColours = (dome.material as THREE.ShaderMaterial).uniforms as { top: { value: THREE.Color }; bottom: { value: THREE.Color } };
  const fog = scene.fog as THREE.Fog;
  const mixed = new THREE.Color();

  return {
    scene,
    setDarkness(amount) {
      const mix = (day: string, night: string, target: THREE.Color) => target.set(day).lerp(mixed.set(night), amount);
      mix(DAY_TOP, DARK.top, skyColours.top.value);
      mix(HORIZON, DARK.horizon, skyColours.bottom.value);
      mix(HORIZON, DARK.fog, fog.color);
      fog.near = 28 - 18 * amount;
      fog.far = 95 - 50 * amount;
      skyLight.intensity = 1.5 + (DARK.sky - 1.5) * amount;
      sun.intensity = 2.4 + (DARK.sun - 2.4) * amount;
    },
    setQuality(low) {
      sun.castShadow = !low;
      for (const { copies, full, keep } of thinnable) copies.count = low ? Math.ceil(full * keep) : full;
    },
    update(time, focus) {
      water.update(time);
      dome.position.set(focus.x, 0, focus.z);
      // Shadows follow the viewer, so they stay sharp wherever you are.
      sun.target.position.set(focus.x, 0, focus.z);
      sun.position.set(focus.x + 18, 32, focus.z + 12);
    },
  };
}
