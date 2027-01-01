
import type { XZ } from '../../../../core/data.ts';
import { hwAt, sideW, type Layout, type Street } from '../../layout.ts';
import type { Drape } from '../../realism/trails-mesh.ts';
import { L } from '../../surfaces.ts';
import { clipHalf, miters } from '../../util.ts';

const SOFT = new Set<number>([L.dirt, L.gravel, L.grass, L.sand, L.mulch]);
const SPILL = 2;

interface Cut { p: XZ[]; x0: number; z0: number; x1: number; z1: number }

function area(r: number[][]) {
  let a = 0;
  for (let i = 1; i < r.length - 1; i++) a += (r[i][0] - r[0][0]) * (r[i + 1][1] - r[0][1]) - (r[i + 1][0] - r[0][0]) * (r[i][1] - r[0][1]);
  return a / 2;
}

function cut(p: XZ[]): Cut | null {
  const a = area(p);
  if (Math.abs(a) < 1e-3) return null;
  const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
  return { p: a < 0 ? [...p].reverse() : p, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}

function outside(p: number[][], c: XZ[]): number[][][] {
  let rest = p;
  const out: number[][][] = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, k = nx * a[0] + nz * a[1];
    const piece = clipHalf(rest, -nx, -nz, -k);
    if (piece.length >= 3 && Math.abs(area(piece)) > 1e-4) out.push(piece);
    rest = clipHalf(rest, nx, nz, k);
    if (rest.length < 3 || Math.abs(area(rest)) < 1e-4) return [p];
  }
  return out;
}

function paving(lay: Layout, st: Street, s0: number, s1: number): Cut[] {
  const pts = st.e.line.slice(s0, s1), r = st.e.hw + SPILL;
  const x0 = Math.min(...pts.map((p) => p[0])) - r, z0 = Math.min(...pts.map((p) => p[1])) - r, x1 = Math.max(...pts.map((p) => p[0])) + r, z1 = Math.max(...pts.map((p) => p[1])) + r;
  const out: Cut[] = [];
  const add = (p: XZ[]) => { const c = cut(p); if (c && c.x1 > x0 && c.x0 < x1 && c.z1 > z0 && c.z0 < z1) out.push(c); };
  const disc = (c: XZ, rad: number) => add(Array.from({ length: 10 }, (_, i): XZ => [c[0] + Math.cos((i * Math.PI) / 5) * rad, c[1] + Math.sin((i * Math.PI) / 5) * rad]));
  for (const { st: o, k } of lay.cover.box(x0, z0, x1, z1)) {
    const e = o.e, Ln = e.line;
    if (o === st || e.hidden || o.prof || e.cls === 'rail' || SOFT.has(o.s.layer)) continue;
    const drive = e.cls === 'drive', a = Ln.p[k], b = Ln.p[k + 1], ka = Ln.s[k], kb = Ln.s[k + 1], l = kb - ka;
    if (l < 0.01) continue;
    const spans: [number, number][] = drive ? [[o.end[0].trim, Ln.len - o.end[1].trim]] : o.vis ?? [];
    const m = miters([Ln.p[Math.max(0, k - 1)], a, b, Ln.p[Math.min(Ln.p.length - 1, k + 2)]].filter((p, i) => (i !== 0 || k > 0) && (i !== 3 || k + 2 < Ln.p.length)));
    const i0 = k > 0 ? 1 : 0, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    const left = drive ? sideW(o.side[0]) : 0, right = drive ? sideW(o.side[1]) : 0;
    for (const [u, v] of spans) {
      const lo = Math.max(u, ka), hi = Math.min(v, kb);
      if (hi - lo < 0.01) continue;
      const at = (s: number, side: number): XZ => {
        const f = (s - ka) / l, w = (drive ? hwAt(o, s) : e.hw) + (side > 0 ? right : left);
        const [mx, mz] = s === ka ? m[i0] : s === kb ? m[i0 + 1] : [nx, nz];
        return [a[0] + (b[0] - a[0]) * f + mx * w * side, a[1] + (b[1] - a[1]) * f + mz * w * side];
      };
      add([at(lo, -1), at(hi, -1), at(hi, 1), at(lo, 1)]);
      if (!drive && lo < 0.01 && e.a.edges.length > 1) disc(a, e.hw);
      if (!drive && hi > Ln.len - 0.01 && e.b.edges.length > 1) disc(b, e.hw);
    }
  }
  return out;
}

export function offPaving(lay: Layout, st: Street, s0: number, s1: number, drapes: Drape[], draw: () => void) {
  const cuts = paving(lay, st, s0, s1);
  if (!cuts.length) return draw();
  for (const d of drapes) {
    const poly = d.poly.bind(d);
    d.poly = (rows, lift) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const q of rows) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
      let parts = [rows];
      for (const c of cuts) {
        if (c.x0 >= x1 || c.x1 <= x0 || c.z0 >= z1 || c.z1 <= z0) continue;
        parts = parts.flatMap((q) => outside(q, c.p));
        if (!parts.length) return;
      }
      for (const q of parts) poly(q, lift);
    };
  }
  try { draw(); } finally { for (const d of drapes) delete (d as Partial<Drape>).poly; }
}
