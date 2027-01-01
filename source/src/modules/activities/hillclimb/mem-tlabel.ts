import * as THREE from 'three/webgpu';
import { PaintedSheet } from '../../../core/hillclimb/mem/tlabel-canvas.ts';

export function iconSheet(c: HTMLCanvasElement, count: number): THREE.Texture {
  const W = c.width, sheet = PaintedSheet.make(W, c.height, 4, { name: 'activities.icons', covered: true, gain: 1.15 });
  if (!sheet) return new THREE.CanvasTexture(c);
  const all = c.getContext('2d')!.getImageData(0, 0, W, c.height).data, n = W / 8;
  for (let i = 0; i < Math.min(count, 64); i++) {
    const x = (i % 8) * n, y = Math.floor(i / 8) * n, data = new Uint8ClampedArray(n * n * 4);
    for (let r = 0; r < n; r++) data.set(all.subarray(((y + r) * W + x) * 4, ((y + r) * W + x + n) * 4), r * n * 4);
    sheet.put({ data, width: n, height: n }, x, y);
  }
  c.width = c.height = 0;
  return sheet.texture;
}
