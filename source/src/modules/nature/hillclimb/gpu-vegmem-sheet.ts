import type * as THREE from 'three/webgpu';
import { pieces, type Rect } from '../../../core/hillclimb/mem/tmaps.ts';
import { VIEWS, type Baked } from '../impostor.ts';

export const NORMAL_BAR = 28;

export function packNormals(normal: THREE.Texture, { w, h }: { w: number; h: number }, tile: number, baked: readonly boolean[] = []) {
  const W = tile * VIEWS, perRow = w / W, at = (i: number): Rect => [(i % perRow) * W, Math.floor(i / perRow) * tile, W, tile];
  const p = pieces(normal, { name: 'impostor-normals', cells: Array.from({ length: (perRow * h) / tile }, (_, i) => at(i)), bar: NORMAL_BAR });
  if (!p) return null;
  baked.forEach((b, i) => { if (b) p.note(...at(i)); });
  return { note: (i: number) => p.note(...at(i)), take: (i: number, b: Baked) => p.take(...at(i), 0, [b.normal]) };
}
