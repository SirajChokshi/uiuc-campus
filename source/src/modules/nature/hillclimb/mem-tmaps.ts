import type * as THREE from 'three/webgpu';
import { pieces, type Rect } from '../../../core/hillclimb/mem/tmaps.ts';
import { FAITHFUL } from '../../../core/slim/compress-gpu.ts';
import { BAKE_RANGE, VIEWS, type Baked } from '../impostor.ts';

export const SHEET_BAR = FAITHFUL + (20 / 2.4) * Math.log10(BAKE_RANGE);

export function packSheet(albedo: THREE.Texture, { w, h }: { w: number; h: number }, tile: number, baked: readonly boolean[] = []) {
  const W = tile * VIEWS, perRow = w / W, at = (i: number): Rect => [(i % perRow) * W, Math.floor(i / perRow) * tile, W, tile];
  const p = pieces(albedo, { name: 'impostors', cells: Array.from({ length: (perRow * h) / tile }, (_, i) => at(i)), bar: SHEET_BAR });
  if (!p) return null;
  baked.forEach((b, i) => { if (b) p.note(...at(i)); });
  return {
    note: (i: number) => p.note(...at(i)),
    take: (i: number, b: Baked) => p.take(...at(i), 0, b.albedo.map((m) => m.data)),
  };
}
