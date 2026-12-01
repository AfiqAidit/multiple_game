// A small white name that floats over a hunter.
import * as THREE from 'three';

/** Height of the label as a share of the screen, whatever the distance. */
const HEIGHT = 0.036;
const PIXELS = 64;
const FONT = `600 40px system-ui, sans-serif`;

export function nameLabel(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = FONT;
  canvas.width = Math.ceil(ctx.measureText(name).width) + 28;
  canvas.height = PIXELS;
  // Changing the size clears the settings, so they are made again.
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // A dark edge keeps white letters readable against the sky and leaves.
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(10, 14, 20, 0.75)';
  ctx.strokeText(name, canvas.width / 2, PIXELS / 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name, canvas.width / 2, PIXELS / 2);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  // Hidden by trees like anything else, so it never reveals someone behind one.
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map, sizeAttenuation: false, fog: false, depthWrite: false }),
  );
  sprite.scale.set((HEIGHT * canvas.width) / PIXELS, HEIGHT, 1);
  return sprite;
}
