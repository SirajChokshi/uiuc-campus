
import type { Model } from '../../model.ts';
import { overPad } from '../../pad-ground.ts';
import type { Item } from '../../props.ts';

export const SEATS = 'modules/world/terrainfix/props.json';

export interface Seats {
  stamp: string;
  spots: number[];
}

export function mapStamp(M: Model) {
  const t = M.t;
  let h = 0;
  for (let r = 0; r < t.rows; r += 7) for (let c = 0; c < t.cols; c += 7) h = (Math.imul(h, 31) + Math.round(t.v(c, r) * 100)) | 0;
  return `2:${t.cols}x${t.rows}:${(h >>> 0).toString(36)}`;
}

export const cm = (v: number) => Math.round(v * 100), mm = (v: number) => Math.round(v * 1000);
const keyOf = (x: number, z: number) => (x + 1e6) * 2e6 + (z + 1e6);

interface Copy { x: number; y: number; z: number; owner?: { off?: boolean } }
export interface Laid<C extends Copy> { copies: C[]; labels: { o: C; q: { c: number[] } }[]; anchored: { cells: Map<unknown, { o: C; out?: unknown }[]> } }

export function seatAll<C extends Copy>(M: Model, b: Seats | undefined, laid?: Laid<C>) {
  if (!b || !M.kerbs || b.stamp !== mapStamp(M) || !b.spots?.length) return 0;
  const S = b.spots, at = new Map<number, number>();
  for (let i = 0; i + 3 < S.length; i += 4) at.set(keyOf(S[i], S[i + 1]), i);
  const by = (x: number, y: number, z: number) => {
    const i = at.get(keyOf(cm(x), cm(z)));
    if (i === undefined || Math.abs(S[i + 2] - y * 1000) > 3) return 0;
    if (overPad(M, 'grass', x, z) !== 'grass' || M.kerbs!.aprons?.at(x, z)) return 0;
    return S[i + 3] / 1000;
  };
  const moved = new Map<object, number>(), out: number[] = [];
  M.F.items.forEach((it, i) => {
    if (it.fixed || it.off) return;
    const d = by(it.x, it.y, it.z);
    if (!d) return;
    it.y += d; moved.set(it, d); out.push(i, d);
  });
  if (laid) {
    const carried = new Map<C, number>();
    for (const o of laid.copies) {
      const it = o.owner as Item | undefined;
      if (!it || it.off || it.fixed || it.x === undefined) continue;
      const d = Math.abs(o.x - it.x) < 0.01 && Math.abs(o.z - it.z) < 0.01 ? moved.get(it) ?? 0 : by(o.x, o.y, o.z);
      if (d) { o.y += d; carried.set(o, d); }
    }
    if (carried.size) {
      for (const { o, q } of laid.labels) { const d = carried.get(o); if (d) for (let i = 1; i < q.c.length; i += 3) q.c[i] += d; }
      for (const l of laid.anchored.cells.values()) for (const a of l) if (a.out && carried.has(a.o)) a.out = undefined;
    }
  }
  if (out.length) M.input.seated = Float64Array.from(out);
  return moved.size;
}

export function reseat(M: Model, list: ArrayLike<number> | undefined) {
  if (list) for (let i = 0; i + 1 < list.length; i += 2) { const it = M.F.items[list[i]]; if (it) it.y += list[i + 1]; }
}
