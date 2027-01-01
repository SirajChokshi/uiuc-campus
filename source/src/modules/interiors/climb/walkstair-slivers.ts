import type { Rect } from '../geom.ts';

const SLIVER = 0.3;
const STEP = 0.1;

export function dropSlivers(pieces: Rect[], holes: Rect[], kept: (x: number, z: number) => boolean): Rect[] {
  const cells = new Map<string, Rect[]>();
  for (const h of holes) for (let x = Math.floor(h.x0); x <= Math.floor(h.x1); x++) for (let z = Math.floor(h.z0); z <= Math.floor(h.z1); z++) {
    const k = `${x},${z}`, l = cells.get(k);
    if (l) l.push(h); else cells.set(k, [h]);
  }
  const open = (x: number, z: number) => !!cells.get(`${Math.floor(x)},${Math.floor(z)}`)?.some((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);
  const out: Rect[] = [];
  for (const r of pieces) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, alongZ = w < d, thin = Math.min(w, d);
    if (thin >= SLIVER) { out.push(r); continue; }
    const lo = alongZ ? r.z0 : r.x0, hi = alongZ ? r.z1 : r.x1, n = Math.max(1, Math.ceil((hi - lo) / STEP));
    const reach = (t: number, dir: number) => {
      for (let e = 0.01; e <= SLIVER - thin + 0.02; e += 0.03) {
        if (open(alongZ ? (dir < 0 ? r.x0 - e : r.x1 + e) : t, alongZ ? t : dir < 0 ? r.z0 - e : r.z1 + e)) return e;
      }
      return Infinity;
    };
    let from = lo, last = false;
    const keep = (a: number, b: number) => { if (b - a > 1e-3) out.push(alongZ ? { x0: r.x0, x1: r.x1, z0: a, z1: b } : { x0: a, x1: b, z0: r.z0, z1: r.z1 }); };
    for (let i = 0; i < n; i++) {
      const a = lo + ((hi - lo) * i) / n, t = a + (hi - lo) / n / 2, e = reach(t, -1);
      const gone = e < Infinity && thin + e + reach(t, 1) <= SLIVER + 0.03 && !kept(alongZ ? (r.x0 + r.x1) / 2 : t, alongZ ? t : (r.z0 + r.z1) / 2);
      if (gone === last) continue;
      if (!last) keep(from, a);
      from = a; last = gone;
    }
    if (!last) keep(from, hi);
  }
  return out;
}
