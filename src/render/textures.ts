// Textures are painted in code, so the game ships no third-party image files.
import * as THREE from 'three';
import type { Surface } from '../sim/map';

const SIZE = 256;
type Painter = (ctx: CanvasRenderingContext2D, random: () => number) => void;

/** Small seeded generator, so textures look identical on every machine. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function fill(ctx: CanvasRenderingContext2D, colour: string): void {
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

function speckle(ctx: CanvasRenderingContext2D, random: () => number, count: number, size: number, alpha: number): void {
  for (let i = 0; i < count; i++) {
    const shade = random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${random() * alpha})`;
    ctx.fillRect(random() * SIZE, random() * SIZE, size, size);
  }
}

function planks(base: string, rows: number): Painter {
  return (ctx, random) => {
    fill(ctx, base);
    const height = SIZE / rows;
    for (let row = 0; row < rows; row++) {
      ctx.fillStyle = `rgba(0,0,0,${random() * 0.18})`;
      ctx.fillRect(0, row * height, SIZE, height);
      for (let grain = 0; grain < 18; grain++) {
        ctx.fillStyle = `rgba(60,30,10,${0.08 + random() * 0.14})`;
        ctx.fillRect(random() * SIZE, row * height + random() * height, 30 + random() * 120, 1);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, row * height, SIZE, 2);
      ctx.fillRect(random() * SIZE, row * height, 2, height);
    }
  };
}

function plain(base: string, count: number, size: number, alpha: number): Painter {
  return (ctx, random) => {
    fill(ctx, base);
    speckle(ctx, random, count, size, alpha);
  };
}

interface Style {
  paint: Painter;
  /** How many metres one copy of the texture covers. */
  scale: number;
  roughness: number;
  metalness?: number;
}

const STYLES: Record<Surface, Style> = {
  carpet: {
    scale: 2,
    roughness: 1,
    paint: (ctx, random) => {
      fill(ctx, '#56616e');
      speckle(ctx, random, 9000, 2, 0.16);
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, SIZE, SIZE);
    },
  },
  wall: { scale: 2.5, roughness: 0.95, paint: plain('#d9d3c7', 3500, 2, 0.07) },
  accent: { scale: 2.5, roughness: 0.9, paint: plain('#2f7f86', 3500, 2, 0.08) },
  wood: { scale: 1.2, roughness: 0.7, paint: planks('#b9854f', 5) },
  darkwood: { scale: 1.2, roughness: 0.6, paint: planks('#6e4a32', 4) },
  concrete: { scale: 1.5, roughness: 0.95, paint: plain('#9a9a96', 5000, 3, 0.14) },
  cardboard: {
    scale: 0.55,
    roughness: 1,
    paint: (ctx, random) => {
      fill(ctx, '#b58a58');
      speckle(ctx, random, 2500, 2, 0.12);
      ctx.fillStyle = 'rgba(225,200,150,0.75)';
      ctx.fillRect(0, SIZE * 0.42, SIZE, SIZE * 0.16);
      ctx.strokeStyle = 'rgba(80,50,20,0.55)';
      ctx.lineWidth = 6;
      ctx.strokeRect(0, 0, SIZE, SIZE);
    },
  },
  metal: {
    scale: 1,
    roughness: 0.38,
    metalness: 0.65,
    paint: (ctx, random) => {
      fill(ctx, '#a8afb6');
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = `rgba(255,255,255,${random() * 0.14})`;
        ctx.fillRect(random() * SIZE, random() * SIZE, 1, 20 + random() * 80);
      }
    },
  },
  plastic: { scale: 1, roughness: 0.5, paint: plain('#33373d', 800, 2, 0.08) },
  fabric: {
    scale: 0.5,
    roughness: 1,
    paint: (ctx, random) => {
      fill(ctx, '#c2603f');
      for (let i = 0; i < SIZE; i += 4) {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(i, 0, 2, SIZE);
        ctx.fillRect(0, i, SIZE, 1);
      }
      speckle(ctx, random, 1500, 2, 0.1);
    },
  },
  leaf: {
    scale: 0.7,
    roughness: 0.9,
    paint: (ctx, random) => {
      fill(ctx, '#2f6b34');
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `hsl(${95 + random() * 45}, 45%, ${22 + random() * 30}%)`;
        ctx.beginPath();
        ctx.ellipse(random() * SIZE, random() * SIZE, 18, 8, random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  },
  ceramic: { scale: 1, roughness: 0.25, paint: plain('#e8e2d6', 300, 2, 0.06) },
  screen: {
    scale: 0.7,
    roughness: 0.2,
    paint: (ctx, random) => {
      fill(ctx, '#10151d');
      for (let y = 30; y < SIZE; y += 22) {
        ctx.fillStyle = random() > 0.5 ? '#4fc3a1' : '#6aa8e0';
        ctx.fillRect(24, y, 40 + random() * 150, 7);
      }
    },
  },
  ball: {
    scale: 1,
    roughness: 0.45,
    paint: (ctx) => {
      fill(ctx, '#f2f2f0');
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#d9423a' : '#2b62c9';
        ctx.fillRect((i * SIZE) / 6, 0, SIZE / 12, SIZE);
      }
    },
  },
};

const cache = new Map<Surface, THREE.MeshStandardMaterial>();

export function material(surface: Surface): THREE.MeshStandardMaterial {
  let result = cache.get(surface);
  if (!result) {
    const style = STYLES[surface];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    style.paint(canvas.getContext('2d')!, seeded(surface.length * 7919 + surface.charCodeAt(0)));
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    result = new THREE.MeshStandardMaterial({ map, roughness: style.roughness, metalness: style.metalness ?? 0 });
    cache.set(surface, result);
  }
  return result;
}

/**
 * A box whose texture repeats at a fixed real-world size on every face,
 * so large walls do not show a stretched image.
 */
export function boxGeometry(width: number, height: number, depth: number, surface: Surface): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const { scale } = STYLES[surface];
  // Face order: +x, -x, +y, -y, +z, -z. Each has four vertices.
  const faces = [
    [depth, height],
    [depth, height],
    [width, depth],
    [width, depth],
    [width, height],
    [width, height],
  ];
  const uv = geometry.getAttribute('uv');
  faces.forEach(([u, v], face) => {
    for (let i = face * 4; i < face * 4 + 4; i++) {
      uv.setXY(i, uv.getX(i) * Math.max(u / scale, 1), uv.getY(i) * Math.max(v / scale, 1));
    }
  });
  return geometry;
}
