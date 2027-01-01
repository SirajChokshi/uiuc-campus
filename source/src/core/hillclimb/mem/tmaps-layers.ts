import type * as THREE from 'three/webgpu';
import type { Writer } from '../../gpu-pixels.ts';
import { pieces } from './tmaps.ts';

type Bytes = Uint8Array | Uint8ClampedArray;
const sizeOf = (t: THREE.Texture) => t.image as { width: number; height: number };

export function surfaceWriter(t: THREE.Texture, w: Writer, name: string, filled: Iterable<number>): Writer {
  const p = pieces(t, { name }), { width, height } = sizeOf(t);
  if (!p) return w;
  for (const i of filled) p.note(0, 0, width, height, i);
  return { blocks: w.blocks, put: (px, x, y, pw, ph, level = 0, layer = 0) => { if (!p.take(0, 0, width, height, layer, [px])) w.put(px, x, y, pw, ph, level, layer); } };
}

export function surfaceLayers<B extends Bytes>(t: THREE.Texture, write: (i: number, levels: B[]) => void, name: string) {
  const p = (t.image as { data: unknown }).data ? null : pieces(t, { name }), { width, height } = sizeOf(t);
  return p ? (i: number, levels: B[]) => { if (!p.take(0, 0, width, height, i, levels)) write(i, levels); } : write;
}
