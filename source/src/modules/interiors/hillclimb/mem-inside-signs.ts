import type * as THREE from 'three/webgpu';
import { offerInside } from './mem-inside-blocks.ts';
import type { Cell } from './mem-inside-judge.ts';

export function cellsOf(list: Iterable<readonly number[]>, w: number, h: number): Cell[] {
  const out: Cell[] = [];
  for (const [u0, v0, u1, v1] of list) {
    const x = Math.max(0, Math.floor(u0 * w)), y = Math.max(0, Math.floor(v0 * h));
    const cw = Math.min(w, Math.ceil(u1 * w)) - x, ch = Math.min(h, Math.ceil(v1 * h)) - y;
    if (cw > 0 && ch > 0) out.push([x, y, cw, ch]);
  }
  return out;
}

export function packSigns(t: THREE.Texture, list: Iterable<readonly number[]>) {
  const img = t.image as { width: number; height: number } | null;
  if (!img || !t.flipY) return;
  const cells = cellsOf(list, img.width, img.height);
  if (cells.length) offerInside(t, { cells }, false);
}
