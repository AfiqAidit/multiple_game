// The pictures in Odd One Out: faces drawn here as shapes, and cube pets turned,
// tilted or shrunk. Both look the same on every device.
import type { Face, Item } from './games/odd';
import type { Icon, Shape } from './games/trick';
import { petUrl } from './pets';

const SKIN_COLOURS = ['#ffd43b', '#ffb3d4', '#a6ebc4', '#b4dcff'];
const INK = '#26104d';
const SVG = 'http://www.w3.org/2000/svg';

function shape(tag: string, attributes: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
  return el;
}

const line = (d: string) => shape('path', { d, fill: 'none', stroke: INK, 'stroke-width': 5.5, 'stroke-linecap': 'round' });

const BROWS: Record<Face['brows'], [string, string]> = {
  flat: ['M24 27 L43 27', 'M57 27 L76 27'],
  arched: ['M24 30 Q33.5 18 43 30', 'M57 30 Q66.5 18 76 30'],
  angry: ['M24 21 L43 31', 'M57 31 L76 21'],
  raised: ['M24 19 L43 19', 'M57 27 L76 27'],
};

function mouth(kind: Face['mouth']): SVGElement {
  if (kind === 'smile') return line('M29 65 Q50 85 71 65');
  if (kind === 'small') return line('M39 69 Q50 78 61 69');
  if (kind === 'flat') return line('M32 72 L68 72');
  if (kind === 'round') return shape('ellipse', { cx: 50, cy: 73, rx: 10, ry: 11, fill: INK });
  return shape('path', { d: 'M29 64 Q50 94 71 64 Z', fill: INK, stroke: INK, 'stroke-width': 4, 'stroke-linejoin': 'round' });
}

function eye(x: number, look: number): SVGElement[] {
  return [
    shape('ellipse', { cx: x, cy: 44, rx: 10, ry: 11, fill: '#ffffff', stroke: INK, 'stroke-width': 3 }),
    shape('circle', { cx: x + look * 4.8, cy: 45, r: 5, fill: INK }),
  ];
}

export function faceSvg(face: Face, skin: number): SVGElement {
  const svg = shape('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
  svg.append(shape('circle', { cx: 50, cy: 50, r: 46, fill: SKIN_COLOURS[skin % SKIN_COLOURS.length], stroke: INK, 'stroke-width': 5 }));
  svg.append(...BROWS[face.brows].map(line));
  svg.append(...eye(34, face.look), ...(face.eyes === 'wink' ? [line('M56 45 Q66 35 76 45')] : eye(66, face.look)));
  if (face.cheeks) for (const x of [20, 80]) svg.append(shape('circle', { cx: x, cy: 62, r: 7, fill: '#ff4f86' }));
  svg.append(mouth(face.mouth));
  return svg;
}

/** One square of a grid: the usual picture, or the odd one. */
export function oddPicture(item: Item, odd: boolean): Element {
  if (item.kind === 'face') return faceSvg(odd ? item.odd : item.base, item.skin);
  const side = item.mirrored ? -1 : 1;
  const facing = odd && item.change === 'turn' ? -side : side;
  const tilt = odd && item.change === 'tilt' ? item.amount : 0;
  const size = odd && item.change === 'shrink' ? item.amount : 1;
  const img = document.createElement('img');
  img.src = petUrl(item.pet);
  img.alt = '';
  img.style.transform = `rotate(${tilt}deg) scale(${size}) scaleX(${facing})`;
  return img;
}

// ---- Trick Button pictures ----------------------------------------------------------

const stroke = { stroke: INK, 'stroke-width': 5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };

const SHAPES: Record<Shape, () => SVGElement[]> = {
  apple: () => [
    shape('path', { d: 'M50 32 C38 20 14 28 14 56 C14 80 32 94 44 90 C48 89 52 89 56 90 C68 94 86 80 86 56 C86 28 62 20 50 32 Z', fill: '#ff4e50', ...stroke }),
    shape('path', { d: 'M50 32 C50 22 53 15 59 10', fill: 'none', ...stroke }),
    shape('path', { d: 'M57 25 C62 13 76 12 83 17 C79 29 67 31 57 25 Z', fill: '#35c46f', ...stroke, 'stroke-width': 4 }),
    shape('ellipse', { cx: 29, cy: 52, rx: 4.5, ry: 9, fill: '#ffffff', opacity: 0.55 }),
  ],
  pear: () => [
    shape('path', { d: 'M50 20 C40 20 38 32 34 42 C26 54 16 62 16 74 C16 90 34 94 50 94 C66 94 84 90 84 74 C84 62 74 54 66 42 C62 32 60 20 50 20 Z', fill: '#b6e02e', ...stroke }),
    shape('path', { d: 'M50 20 C50 14 52 10 57 6', fill: 'none', ...stroke }),
    shape('ellipse', { cx: 30, cy: 74, rx: 4.5, ry: 8, fill: '#ffffff', opacity: 0.5 }),
  ],
  star: () => [
    shape('polygon', { points: '50,6 62,36 94,38 69,58 78,90 50,72 22,90 31,58 6,38 38,36', fill: '#ffd43b', ...stroke }),
  ],
  hourglass: () => [
    shape('path', { d: 'M30 12 C30 40 46 44 50 50 C54 56 70 60 70 88 L30 88 C30 60 46 56 50 50 C54 44 70 40 70 12 Z', fill: '#b4dcff', ...stroke }),
    shape('path', { d: 'M38 84 L62 84 C60 72 54 66 50 60 C46 66 40 72 38 84 Z', fill: '#ffd43b' }),
    shape('path', { d: 'M40 20 L60 20 C58 30 54 36 50 40 C46 36 42 30 40 20 Z', fill: '#ffd43b' }),
    shape('path', { d: 'M24 10 L76 10 M24 91 L76 91', fill: 'none', ...stroke, 'stroke-width': 8 }),
  ],
  turn: () => [
    shape('path', { d: 'M17 52 A33 33 0 0 1 66 22', fill: 'none', stroke: '#7b3ff2', 'stroke-width': 11, 'stroke-linecap': 'round' }),
    shape('polygon', { points: '56,6 88,26 58,44', fill: '#7b3ff2', ...stroke, 'stroke-width': 3 }),
    shape('path', { d: 'M83 48 A33 33 0 0 1 34 78', fill: 'none', stroke: '#7b3ff2', 'stroke-width': 11, 'stroke-linecap': 'round' }),
    shape('polygon', { points: '44,94 12,74 42,56', fill: '#7b3ff2', ...stroke, 'stroke-width': 3 }),
  ],
};

/** A picture for Trick Button: one of our drawn shapes, or a cube pet. */
export function trickIcon(icon: Icon): Element {
  if ('pet' in icon) {
    const img = document.createElement('img');
    img.src = petUrl(icon.pet);
    img.alt = '';
    return img;
  }
  const svg = shape('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
  svg.append(...SHAPES[icon.shape]());
  return svg;
}
