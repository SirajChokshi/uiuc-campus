
import type { AtlasPaint, AtlasSlot, CanvasAtlas } from '../../../core/canvas-atlas.ts';

type Quad = { key: string; c: readonly number[] };
type Atlas = Pick<CanvasAtlas, 'width' | 'height' | 'acquire'>;

const REACH = 130, CELL = 130;
const ROOM = 0.6;
const scales = new WeakMap<object, number>();
const LABEL = /^(name|plate\d*)$/;

function texels(key: string) {
  const tag = key.slice(0, Math.max(0, key.indexOf(':')));
  if (tag === 'name') return 384 * 64;
  const tall = /^plate(\d*)$/.exec(tag);
  return tall ? 344 * (Number(tall[1]) || 200) : 0;
}

export function busiest(quads: readonly Quad[]) {
  const grid = new Map<number, { key: string; x: number; z: number; a: number }[]>(), all: { key: string; x: number; z: number; a: number }[] = [];
  const at = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  const seen = new Set<string>();
  for (const q of quads) {
    const a = texels(q.key), x = q.c[0], z = q.c[2];
    const id = `${q.key}|${Math.round(x / 4)}|${Math.round(z / 4)}`;
    if (!a || seen.has(id)) continue;
    seen.add(id);
    const p = { key: q.key, x, z, a }, k = at(Math.floor(x / CELL), Math.floor(z / CELL));
    all.push(p);
    const l = grid.get(k); if (l) l.push(p); else grid.set(k, [p]);
  }
  let most = 0;
  const here = new Set<string>();
  for (const p of all) {
    here.clear();
    let sum = 0;
    const i = Math.floor(p.x / CELL), j = Math.floor(p.z / CELL);
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (const q of grid.get(at(u, v)) ?? []) {
      if (here.has(q.key) || Math.hypot(q.x - p.x, q.z - p.z) >= REACH) continue;
      here.add(q.key); sum += q.a;
    }
    most = Math.max(most, sum);
  }
  return most;
}

export function sharpenLabels(atlas: Atlas, quads: readonly Quad[]) {
  const need = busiest(quads), room = atlas.width * atlas.height * ROOM;
  const k = !need ? 1 : need * 4 <= room ? 2 : need * 2.25 <= room ? 1.5 : 1;
  scales.set(atlas, k);
  return k;
}

export function labelSlot(atlas: Atlas, key: string, kind: string, w: number, h: number, paint: AtlasPaint): AtlasSlot | null {
  const k = scales.get(atlas) ?? 1;
  if (k > 1 && LABEL.test(kind)) {
    const big = atlas.acquire(key, Math.round(w * k), Math.round(h * k), (g, W, H) => { g.scale(W / w, H / h); paint(g, w, h); });
    if (big) return big;
  }
  return atlas.acquire(key, w, h, paint);
}
