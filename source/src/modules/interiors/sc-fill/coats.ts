import type { Buf, Mat, Mesher } from '../mesher.ts';
import { Face } from '../ornament.ts';
import { HALF, type Plan, type PRoom, type Wall } from '../plan.ts';
import { runsIn } from './runs.ts';

const NEAR = 0.0015, FAR = 0.016;
const coating = (m: Mat) => m.startsWith('lib:') || m === 'wall_paint' || m === 'brick' || m === 'stone' || m === 'concrete' || m === 'wood' || m === 'floor_tile' || m === 'floor_wood' || m === 'fabric';
const edging = (m: Mat) => m === 'paint' || m === 'wood' || m === 'wall_paint';

interface Piece { b: Buf; k: number; t0: number; t1: number; y0: number; y1: number }
interface Side { r: PRoom; w: Wall; sg: number; e: number; coats: Map<Buf, Piece[]> }

export type Mark = Map<Buf, number>;
export const markMesh = (M: Mesher): Mark => new Map([...M.bufs.values()].map((b) => [b, b.n]));

const sideOf = (r: PRoom, w: Wall): Side => ({ r, w, sg: w.left === r.i ? 1 : -1, e: w.left < 0 || w.right < 0 ? 0 : HALF, coats: new Map() });

export function stripCoats(M: Mesher, plan: Plan, mark: Mark, bare: (r: PRoom) => boolean, clear: (r: PRoom) => boolean = () => false): number {
  const sides = new Map<number, Side[]>(), floors = new Set<number>();
  for (const r of plan.rooms) {
    if (bare(r)) sides.set(r.i, [...new Set(r.walls)].filter((w) => !w.gap).map((w) => sideOf(r, w)));
    if (clear(r)) floors.add(r.i);
  }
  if (!sides.size && !floors.size) return 0;
  const each = (pick: (m: Mat) => boolean, fn: (b: Buf, k: number, a: number, c: number, d: number) => void) => {
    for (const [m, b] of M.bufs) {
      if (!pick(m)) continue;
      const from = mark.get(b) ?? 0, I = b.idx;
      if (b.n <= from) continue;
      for (let k = 0; k + 2 < I.length; k += 3) if (I[k] >= from) fn(b, k, I[k] * 3, I[k + 1] * 3, I[k + 2] * 3);
    }
  };
  const place = (s: Side, P: number[], a: number, c: number, d: number) => {
    const { w, sg, e } = s;
    let t0 = Infinity, t1 = -Infinity, o0 = Infinity, o1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const v of [a, c, d]) {
      const x = P[v] - w.a[0], z = P[v + 2] - w.a[1], t = x * w.dx + z * w.dz, o = (z * w.dx - x * w.dz) * sg - e;
      t0 = Math.min(t0, t); t1 = Math.max(t1, t); o0 = Math.min(o0, o); o1 = Math.max(o1, o); y0 = Math.min(y0, P[v + 1]); y1 = Math.max(y1, P[v + 1]);
    }
    return { t0, t1, o0, o1, y0, y1 };
  };
  if (sides.size) each(coating, (b, k, a, c, d) => {
    const P = b.pos, nx = b.nor[a], nz = b.nor[a + 2];
    if (Math.abs(b.nor[a + 1]) > 0.1) return;
    const list = sides.get(plan.roomAt((P[a] + P[c] + P[d]) / 3 + nx * 0.3, (P[a + 2] + P[c + 2] + P[d + 2]) / 3 + nz * 0.3));
    if (!list) return;
    for (const s of list) {
      if ((nz * s.w.dx - nx * s.w.dz) * s.sg < 0.98) continue;
      const q = place(s, P, a, c, d), mid = (q.t0 + q.t1) / 2;
      if (q.o0 < NEAR || q.o1 > FAR || mid < -0.2 || mid > s.w.len + 0.2) continue;
      const l = s.coats.get(b) ?? s.coats.set(b, []).get(b)!;
      l.push({ b, k, t0: q.t0, t1: q.t1, y0: q.y0, y1: q.y1 });
      return;
    }
  });
  const gone = new Map<Buf, Set<number>>(), drop = (b: Buf, k: number) => (gone.get(b) ?? gone.set(b, new Set()).get(b)!).add(k);
  const rails = new Map<Side, { y: number; t0: number; t1: number }>();
  let n = 0;
  for (const list of sides.values()) for (const s of list) for (const [b, ps] of s.coats) {
    let lo = Infinity, hi = -Infinity, t0 = Infinity, t1 = -Infinity, area = 0;
    for (const p of ps) { lo = Math.min(lo, p.y0); hi = Math.max(hi, p.y1); t0 = Math.min(t0, p.t0); t1 = Math.max(t1, p.t1); area += ((p.t1 - p.t0) * (p.y1 - p.y0)) / 2; }
    const tall = hi > s.r.h - 0.3 && hi - lo > 1.2, low = lo < 0.25 && hi > 0.5 && hi < 2.2;
    if (area < 0.8 || !(tall || low)) continue;
    for (const p of ps) drop(b, p.k);
    n += ps.length;
    if (!tall) rails.set(s, { y: hi, t0, t1 });
  }
  if (rails.size) each(edging, (b, k, a, c, d) => {
    const P = b.pos, y0 = Math.min(P[a + 1], P[c + 1], P[d + 1]), y1 = Math.max(P[a + 1], P[c + 1], P[d + 1]);
    if (y1 < 0.4 || y0 > 2.3 || y1 - y0 > 0.15) return;
    for (const s of sides.get(plan.roomAt((P[a] + P[c] + P[d]) / 3, (P[a + 2] + P[c + 2] + P[d + 2]) / 3)) ?? []) {
      const q = rails.get(s);
      if (!q || y0 < q.y - 0.25 || y1 > q.y + 0.12) continue;
      const p = place(s, P, a, c, d);
      if (p.o0 < -0.01 || p.o1 > 0.05 || p.t0 < q.t0 - 0.05 || p.t1 > q.t1 + 0.05 || p.t1 - p.t0 < 0.4) continue;
      drop(b, k); n++;
      return;
    }
  });
  if (floors.size) each((m) => m === 'floor_carpet', (b, k, a, c, d) => {
    const P = b.pos;
    if (b.nor[a + 1] < 0.9 || P[a + 1] < 0.003 || P[a + 1] > 0.015) return;
    if (floors.has(plan.roomAt((P[a] + P[c] + P[d]) / 3, (P[a + 2] + P[c + 2] + P[d + 2]) / 3))) { drop(b, k); n++; }
  });
  for (const [b, set] of gone) {
    const I = b.idx;
    let o = 0;
    for (let k = 0; k < I.length; k += 3) if (!set.has(k)) { I[o++] = I[k]; I[o++] = I[k + 1]; I[o++] = I[k + 2]; }
    I.length = o;
  }
  return n;
}

export function drawFrieze(M: Mesher, r: PRoom, c: number) {
  const y0 = r.h - 0.3, y1 = r.h - 0.2;
  for (const w of new Set(r.walls)) {
    if (w.gap) continue;
    const { sg, e } = sideOf(r, w), F = new Face(M, sg * e, sg);
    M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
    const run = runsIn(r)?.run(w, r), end = run?.hi ?? w.len - e;
    let t = run?.lo ?? e;
    for (const k of w.cuts.filter((q) => q.y1 > y0 - 0.1 && q.y0 < y1).sort((p, q) => p.t0 - q.t0)) { F.flat('paint', c, t, Math.min(k.t0 - 0.1, end), y0, y1, 0.006); t = Math.max(t, k.t1 + 0.1); }
    F.flat('paint', c, t, end, y0, y1, 0.006);
  }
  M.place();
}
