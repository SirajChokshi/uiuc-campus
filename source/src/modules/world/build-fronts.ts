import type { Bounds } from '../../core/data.ts';
import { B_PATH, type Out } from './build-roads.ts';
import { drapeJoined } from './fronts-drape.ts';
import { FRONT_Y, type Paving, type Sect } from './fronts.ts';
import { L } from './surfaces.ts';
import { clipHalf } from './util.ts';

export function buildPaving(o: Out, p: Paving, b: Bounds, r: Sect[] = p.ribs) {
  const { g, lod } = o, fitted = r !== p.ribs, raised = lod === 0, far = lod === 2 ? 0.05 : 0;
  g.use(p.s.layer, p.s.tint, 1, B_PATH);
  const tol = g.tol;
  g.tol = lod > 0 ? 0.03 : 0;
  const V = (s: Sect, d: number, h: number) => {
    const x = s.x + s.nx * d, z = s.z + s.nz * d, u = x - p.ox, v = z - p.oz;
    return [x, z, u * p.ux + v * p.uz, v * p.ux - u * p.uz, h + far];
  };
  const joined = raised && !g.t.flat && !g.flatOnly ? ([] as number[][][]) : undefined;
  const put = (t: number[][]) => {
    if (joined) { joined.push(t); return; }
    let q = t, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const v of t) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); z0 = Math.min(z0, v[1]); z1 = Math.max(z1, v[1]); }
    if (x1 <= b.minX || x0 >= b.maxX || z1 <= b.minZ || z0 >= b.maxZ) return;
    if (x0 < b.minX || x1 > b.maxX || z0 < b.minZ || z1 > b.maxZ) q = clipHalf(clipHalf(clipHalf(clipHalf(q, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ);
    if (q.length >= 3) g.drape(q);
  };
  const quad = (a: number[], c: number[], d: number[], e: number[]) => { put([a, c, d]); put([a, d, e]); };
  const step = lod === 0 ? 1 : lod === 1 ? 2 : 4;
  for (let i = 0; i < r.length - 1; ) {
    let j = i + 1;
    while (j < r.length - 1 && j - i < step && Math.abs(r[j].len - r[i].len) < 1) j++;
    const A = r[i], B = r[j];
    if (raised && (A.ease || B.ease)) {
      const ma = V(A, A.ease, FRONT_Y), mb = V(B, B.ease, FRONT_Y);
      const edge = (s: Sect) => V(s, fitted && s.lip ? -0.12 : 0, s.top);
      quad(edge(A), edge(B), mb, ma);
      quad(ma, mb, V(B, B.len, FRONT_Y), V(A, A.len, FRONT_Y));
    } else quad(V(A, A.ease ? 0 : -A.back, FRONT_Y), V(B, B.ease ? 0 : -B.back, FRONT_Y), V(B, B.len, FRONT_Y), V(A, A.len, FRONT_Y));
    i = j;
  }
  if (joined) drapeJoined(g, joined, b);
  g.tol = tol;
  if (raised) for (const n of [0, 1]) {
    const s = r[n ? r.length - 1 : 0], t = r[n ? r.length - 2 : 1];
    if (!p.open[n] || !s.ease) continue;
    const a = V(s, 0, 0), c = V(s, s.ease, 0), ya = g.t.at(a[0], a[1]), yc = g.t.at(c[0], c[1]);
    g.use(L.concrete, 0xffffff, 0.85, 0);
    g.faceTo([a[0], ya - 0.15, a[1]], [c[0], yc - 0.15, c[1]], [c[0], yc + FRONT_Y, c[1]], [a[0], ya + s.top, a[1]], s.x - t.x, 0, s.z - t.z);
  }
}
