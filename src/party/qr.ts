// A QR code drawn as a picture: dark squares on white, with the clear margin that
// phone cameras need around it.
import qrcode from 'qrcode-generator';
import { h } from './dom';

const MARGIN = 4;
const CELL = 12;

export function qrPicture(text: string): HTMLCanvasElement {
  // Type 0 picks the smallest code that fits; M survives glare and a bit of blur.
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const size = (count + MARGIN * 2) * CELL;
  const canvas = h('canvas', { class: 'qr', width: size, height: size, 'aria-label': 'QR code to join the room' });
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, size, size);
  pen.fillStyle = '#26104d';
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) pen.fillRect((column + MARGIN) * CELL, (row + MARGIN) * CELL, CELL, CELL);
    }
  }
  return canvas;
}
