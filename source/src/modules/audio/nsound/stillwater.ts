import type { Area, Bounds, Polygon, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, ringArea } from '../../../core/geo.ts';

type Near = { x: number; z: number; d: number };
type Kind = (a: Area) => 'creek' | 'pond' | null;
interface Body { a: Area; box: Bounds; rank: number; size: number }

const meets = (a: Bounds, b: Bounds) => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
const holds = (b: Body, x: number, z: number) => x >= b.box.minX && x <= b.box.maxX && z >= b.box.minZ && z <= b.box.maxZ && inPolygon(b.a.polygon, x, z);
const rankOf = (a: Area) => (a.tags?.inferred === 'outline' ? 0 : 2) + (a.tags?.water || a.tags?.waterway ? 1 : 0);

function pieces(a: XZ, b: XZ, cutters: Body[], keep: (x: number, z: number) => boolean, out: number[]) {
  const dx = b[0] - a[0], dz = b[1] - a[1], ts = [0, 1];
  for (const c of cutters) for (const r of c.a.polygon) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ex = r[i][0] - r[j][0], ez = r[i][1] - r[j][1], den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const ox = r[j][0] - a[0], oz = r[j][1] - a[1], t = (ox * ez - oz * ex) / den, u = (ox * dz - oz * dx) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
  }
  ts.sort((m, n) => m - n);
  for (let i = 1; i < ts.length; i++) {
    const t0 = ts[i - 1], t1 = ts[i], m = (t0 + t1) / 2;
    if (t1 - t0 > 1e-6 && keep(a[0] + dx * m, a[1] + dz * m)) out.push(a[0] + dx * t0, a[1] + dz * t0, a[0] + dx * t1, a[1] + dz * t1);
  }
}
const eachEdge = (p: Polygon, f: (a: XZ, b: XZ) => void) => { for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) f(r[j], r[i]); };

export class Flow {
  private creek: Body;
  private ponds: Body[];
  private edges: number[];
  constructor(creek: Body, ponds: Body[], edges: number[]) { this.creek = creek; this.ponds = ponds; this.edges = edges; }
  get empty() { return !this.edges.length; }
  nearest(x: number, z: number, out: Near) {
    if (!this.empty && holds(this.creek, x, z) && !this.ponds.some((p) => holds(p, x, z))) { out.x = x; out.z = z; out.d = 0; return out; }
    let best = Infinity;
    const e = this.edges;
    for (let i = 0; i < e.length; i += 4) {
      const ax = e[i], az = e[i + 1], dx = e[i + 2] - ax, dz = e[i + 3] - az, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      const px = ax + dx * t, pz = az + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; out.x = px; out.z = pz; }
    }
    out.d = Math.sqrt(best);
    return out;
  }
}

const same = (a: Body, b: Body) => Math.abs(a.size - b.size) < 1 && Math.abs(a.box.minX - b.box.minX) < 0.1 && Math.abs(a.box.maxZ - b.box.maxZ) < 0.1;

export function flows(areas: readonly Area[] | undefined, kind: Kind): Map<string, Flow> {
  const creeks: Body[] = [], ponds: Body[] = [], out = new Map<string, Flow>();
  for (const a of areas ?? []) {
    if (a.kind !== 'water' || !(a.polygon?.[0]?.length >= 3)) continue;
    const k = kind(a);
    if (k) (k === 'creek' ? creeks : ponds).push({ a, box: boundsOf(a.polygon[0]), rank: rankOf(a), size: Math.abs(ringArea(a.polygon[0])) });
  }
  for (const c of creeks) {
    const over: Body[] = [];
    for (const p of ponds) if (meets(c.box, p.box) && (p.rank > c.rank || (p.rank === c.rank && p.size >= c.size)) && !over.some((o) => same(o, p))) over.push(p);
    if (!over.length) continue;
    const still = (x: number, z: number) => over.some((p) => holds(p, x, z));
    const edges: number[] = [];
    let cut = false;
    eachEdge([c.a.polygon[0]], (a, b) => pieces(a, b, over, (x, z) => { if (!still(x, z)) return true; cut = true; return false; }, edges));
    const before = edges.length;
    for (const p of over) eachEdge(p.a.polygon, (a, b) => pieces(a, b, [c, ...over.filter((o) => o !== p)], (x, z) => holds(c, x, z) && !over.some((o) => o !== p && holds(o, x, z)), edges));
    if (cut || edges.length > before) out.set(c.a.id, new Flow(c, over, edges));
  }
  return out;
}
